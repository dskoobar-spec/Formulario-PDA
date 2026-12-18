import type { IncomingMessage, ServerResponse } from 'http';

const SPREADSHEET_ID_PATTERN = /^[a-zA-Z0-9_-]{10,120}$/;
const MAX_XLSX_BYTES = 15 * 1024 * 1024; // 15 MB

function sendJson(res: ServerResponse, statusCode: number, payload: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Método no permitido.' });
    return;
  }

  let spreadsheetId = '';
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    spreadsheetId = (parsedUrl.searchParams.get('id') || '').trim();
  } catch {
    sendJson(res, 400, { error: 'Parámetros de solicitud inválidos.' });
    return;
  }

  if (!SPREADSHEET_ID_PATTERN.test(spreadsheetId)) {
    sendJson(res, 400, {
      error: 'ID de Google Sheets inválido. Pega el enlace completo de tu hoja de cálculo.',
    });
    return;
  }

  // Strictly hardcoded Google Sheets export host and path — zero SSRF surface
  const exportUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=xlsx`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const upstream = await fetch(exportUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'ISS-PDA-SheetsSync/1.0',
      },
    });

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();

    if (!upstream.ok || contentType.includes('text/html')) {
      sendJson(res, 403, {
        error:
          'Esta hoja de Google Sheets es privada. En Google Sheets haz clic en "Compartir" → "Cualquier persona con el enlace (Lector)" y vuelve a intentar, o inicia sesión con Google.',
      });
      return;
    }

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_XLSX_BYTES) {
      sendJson(res, 413, { error: 'El archivo de Google Sheets excede el tamaño máximo permitido (15 MB).' });
      return;
    }

    const buffer = Buffer.from(arrayBuffer);
    res.statusCode = 200;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(buffer.byteLength));
    res.end(buffer);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    sendJson(res, 502, {
      error: isAbort
        ? 'Tiempo de espera agotado al consultar Google Sheets. Intenta nuevamente.'
        : 'No se pudo descargar la hoja desde Google Sheets. Verifica que el enlace sea válido y público para lectura.',
    });
  } finally {
    clearTimeout(timeout);
  }
}
