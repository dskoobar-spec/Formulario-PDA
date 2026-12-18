/**
 * Lightweight, dependency-free PDF 1.4 generator for seeded public CLS agreements.
 * Produces genuine, standards-compliant PDF files readable by Chrome, Safari, Edge, and Adobe Reader.
 */

function escapePdfText(text: string): string {
  // Normalize accented Spanish characters to clean Latin-1 / ASCII-safe WinAnsi representation
  const normalized = text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[áàä]/g, 'a')
    .replace(/[éèë]/g, 'e')
    .replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o')
    .replace(/[úùü]/g, 'u')
    .replace(/[ÁÀÄ]/g, 'A')
    .replace(/[ÉÈË]/g, 'E')
    .replace(/[ÍÌÏ]/g, 'I')
    .replace(/[ÓÒÖ]/g, 'O')
    .replace(/[ÚÙÜ]/g, 'U')
    .replace(/ñ/g, 'n')
    .replace(/Ñ/g, 'N')
    .replace(/[^\x20-\x7E]/g, ' ');
  return normalized;
}

export interface AgreementPdfContent {
  title: string;
  referenceCode: string;
  portName: string;
  terminalName: string;
  operatorName: string;
  cargoService: string;
  effectiveDate: string;
  expiryDate: string;
  clauses: string[];
}

export function generateAgreementPdfBuffer(doc: AgreementPdfContent): Buffer {
  const lines: Array<{ text: string; size: number; bold?: boolean; y: number; color?: string }> = [
    { text: 'PORT TARIFF BLACK LABEL - DIRECTORIO PORTUARIO Y CLS', size: 9, bold: true, y: 748, color: '0.45 0.35 0.16' },
    { text: doc.title, size: 16, bold: true, y: 720, color: '0.07 0.11 0.17' },
    { text: `Referencia Oficial: ${doc.referenceCode}   |   Vigencia: ${doc.effectiveDate} a ${doc.expiryDate}`, size: 9.5, y: 698, color: '0.28 0.34 0.42' },
    { text: 'DATOS DE LA PLAZA Y OPERADOR PORTUARIO', size: 10.5, bold: true, y: 664, color: '0.07 0.11 0.17' },
    { text: `Puerto de Operacion: ${doc.portName}`, size: 10, y: 644 },
    { text: `Terminal / Operador: ${doc.terminalName} (${doc.operatorName})`, size: 10, y: 628 },
    { text: `Servicio de Carga CLS: ${doc.cargoService}`, size: 10, y: 612 },
    { text: 'CONDICIONES COMERCIALES Y RECARGOS APLICABLES', size: 10.5, bold: true, y: 576, color: '0.07 0.11 0.17' },
  ];

  let cursorY = 554;
  for (const clause of doc.clauses) {
    // Wrap long lines cleanly at ~82 chars
    const words = clause.split(' ');
    let current = '';
    const wrapped: string[] = [];
    for (const w of words) {
      if ((current + ' ' + w).trim().length > 82) {
        wrapped.push(current.trim());
        current = w;
      } else {
        current = (current + ' ' + w).trim();
      }
    }
    if (current) wrapped.push(current);

    wrapped.forEach((segment, idx) => {
      lines.push({
        text: idx === 0 ? `- ${segment}` : `  ${segment}`,
        size: 9.5,
        y: cursorY,
      });
      cursorY -= 15;
    });
    cursorY -= 6;
  }

  lines.push({
    text: 'Documento autorizado para consulta y descarga publica en el Directorio Portuario Black Label.',
    size: 8.5,
    y: 72,
    color: '0.4 0.45 0.52',
  });

  const streamCommands: string[] = [
    // Subtle header rule
    '0.78 0.63 0.36 RG',
    '1.5 w',
    '54 686 m 558 686 l S',
    '0.84 0.87 0.91 RG',
    '0.75 w',
    '54 596 m 558 596 l S',
    '54 92 m 558 92 l S',
  ];

  for (const item of lines) {
    const fontKey = item.bold ? '/F2' : '/F1';
    const rgb = item.color ?? '0.12 0.16 0.22';
    streamCommands.push(
      `BT ${rgb} rg ${fontKey} ${item.size} Tf 54 ${item.y} Td (${escapePdfText(item.text)}) Tj ET`
    );
  }

  const streamBody = streamCommands.join('\n');
  const streamLen = Buffer.byteLength(streamBody, 'utf8');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
