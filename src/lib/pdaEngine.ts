import {
  AGENCY_FEE_CHAPTERS,
  classifyServiceKind,
  matchServiceDirectoryItem,
} from './serviceDirectory';
import { matchTrbBracket, round2, sanitizeRoe } from './tariffLogic';
import type { PortRecord, TariffRecord, TerminalRecord } from './types';
import type {
  PdaCalculationResult,
  PdaComputedConcept,
  PdaComputedRubro,
  PdaComputedSubItem,
  PdaConcept,
  PdaFieldLabels,
  PdaFormData,
  PdaOpsRateRecord,
  PdaPdfTemplateSettings,
  PdaRubroConfig,
  PdaSubItem,
  PdaSubItemCalcMode,
  PdaWorkspaceConfig,
} from './pdaTypes';

export const DEFAULT_PDA_FIELD_LABELS: PdaFieldLabels = {
  product: 'PRODUCTO (CARGO)',
  vesselType: 'TIPO DE BUQUE',
  purpose: 'PROPÓSITO',
  port: 'PUERTO',
  terminal: 'TERMINAL / SUBTERMINAL',
  principal: 'PRINCIPAL',
  invoice: 'INVOICE',
  vessel: 'BUQUE',
  dwt: 'DWT',
  grt: 'GRT / UAB',
  loa: 'LOA (M)',
  beam: 'BEAM (M)',
  quantity: 'QUANTITY',
  opsRate: 'OPS RATE / HR',
  portStay: 'PORT STAY (HRS)',
  roe: 'ROE (USD/MXN)',
  eta: 'ETA',
  crewOn: 'ON (Embarque / ON-Signers)',
  crewOff: 'OFF (Desembarque / OFF-Signers)',
  inspectors: 'Inspectors (Inspectores)',
  technicians: 'Technicians (Técnicos)',
};

export const DEFAULT_PDA_RUBROS: PdaRubroConfig[] = [
  {
    id: 'port',
    title: 'Port Charges',
    subtitle: 'Derechos de puerto, muellaje, practicaje, remolque, lancha y autoridades',
    pdfHeader: 'Port Charges',
  },
  {
    id: 'crew',
    title: 'Crew Charges',
    subtitle: 'Cambio de tripulación (ON/OFF-Signers), traslados, hotel y visas',
    pdfHeader: 'Crew Charges',
  },
  {
    id: 'husbandry',
    title: 'Husbandry Charges',
    subtitle: 'Inspectores, técnicos, visitas médicas, lancha husbandry y logística',
    pdfHeader: 'Husbandry Charges',
  },
  {
    id: 'agency',
    title: 'Agency Charges',
    subtitle: 'Honorarios de agenciamiento, estadía adicional, comunicación y gastos',
    pdfHeader: 'Agency Charges',
  },
];

export const DEFAULT_PDA_PDF_SETTINGS: PdaPdfTemplateSettings = {
  documentTitle: 'PROFORMA DISBURSEMENT ACCOUNT',
  advanceNotice: '100% Advance of the Pda sent 7 days before arrival vessel is required.',
  indicativeNote:
    '** Indicative rate for information only, This is subject to change acc to daily rate fluctuation.',
  officeTitle: 'ISS Coatzacoalcos, Mexico. Office Full Style',
  officeLines: [
    'Salvador Diaz Miron # 2115B, Col. Puerto Mexico',
    'Coatzacoalcos, Mexico. CP. 96510',
    'Telephone: +52 921 1456202',
    'Email: ISS.Coatza@iss-shipping.com',
    'Email: Ana.Ahuet@iss-shipping.com',
    'Email: Rafael.Dominguez@iss-shipping.com',
    'Email: Jose.Martinez@iss-shipping.com',
  ],
  bankTitle: 'ISS Bank Details for deposit purpose',
  bankLines: [
    'Citibank, N.A. London Branch',
    'Bank Address: 33 Canada Square, Canary Wharf, London E14 5LB, United Kingdom.',
    'Account No: GB90CITI18500814230531',
    'Swift Number: CITIGB2L',
    'Currency: USD US Dollar',
    'Account owner: ISS MARINE SERVICES MEXICO SA DE CV',
  ],
  remittanceNotice:
    'Please arrange to remit the above total amount (full funds) to our bank account 07 DAYS BEFORE ARRIVAL OF VESSEL. In case you are acting on behalf of another party, please state clearly the name and full style of this party, stating specifically which services should be charged to their account.',
  disclaimer:
    'DISCLAIMER : The information in this document is for general information purposes only. Whilst all reasonable endeavours are made to make this information as reliable as possible, including, where applicable, as regards taxes and exchange rates, we make no representations or warranties of any kind, express or implied, about the completeness, accuracy, suitability or availability of the information for any purpose. Any reliance placed on this information is therefore strictly at your own risk: in no event will we be liable for any loss or damage whatsoever, including, without limitation, indirect or consequential loss or damage, arising from or out of, or in connection with, the use of this information. Our standard billing method will be via email and you will receive your final Disbursement Account ("DA") in \'.PDF\' format. If you require the DA to be sent via the mail, this should be explicitly requested at/upon appointment.',
  portStayFootnote: 'Subject to rate and weather conditions',
};

export function createDefaultPdaConcepts(): PdaConcept[] {
  return [
    // ======================== RUBRO 1: PORT CHARGES ========================
    {
      id: 'pda-harbor-master',
      rubroId: 'port',
      code: 'COA-HM-01',
      provider: 'Capitanía de Puerto',
      title: 'Capitanía de Puerto (Arribo, Fondeo y Despacho)',
      pdfTitle: 'Harbor Master Fee',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'arribo, despacho',
      subItems: [
        {
          id: 'hm-arrival',
          label: 'Arribo',
          labelEn: 'Arrival',
          unitLabel: 'Por servicio',
          calcMode: 'per_qty',
          scheduleType: 'ordinario',
          rate: 8393.01,
          qty: 1,
        },
        {
          id: 'hm-anchorage',
          label: 'Fondeo',
          labelEn: 'Anchorage',
          unitLabel: 'Por servicio',
          calcMode: 'per_qty',
          scheduleType: 'ordinario',
          rate: 8393.01,
          qty: 1,
        },
        {
          id: 'hm-clearance',
          label: 'Despacho',
          labelEn: 'Clearance',
          unitLabel: 'Por servicio',
          calcMode: 'per_qty',
          scheduleType: 'ordinario',
          rate: 8393.02,
          qty: 1,
        },
      ],
    },
    {
      id: 'pda-port-dues',
      rubroId: 'port',
      code: 'COA-PORT-01',
      provider: 'ASIPONA',
      title: 'Derecho de Puerto (Fijo + Variable)',
      pdfTitle: 'Port Dues',
      currency: 'MXN',
      vatPct: 16,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'puerto fijo',
      subItems: [
        {
          id: 'port-fixed',
          label: 'Puerto Fijo (Cuota Base)',
          labelEn: 'Fixed Port Base',
          unitLabel: 'Cuota base',
          calcMode: 'fixed',
          rate: 29997,
          qty: 1,
        },
        {
          id: 'port-variable',
          label: 'Puerto Variable (Por GRT)',
          labelEn: 'Variable GRT',
          unitLabel: 'MXN / GRT',
          calcMode: 'grt_rate',
          rate: 5.4,
          qty: 1,
        },
      ],
    },
    {
      id: 'pda-dockage',
      rubroId: 'port',
      code: 'COA-DOCK-COM',
      provider: 'ASIPONA',
      title: 'Atraque / Muellaje',
      pdfTitle: 'Dockage',
      currency: 'MXN',
      vatPct: 16,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'atraque',
      subItems: [
        {
          id: 'dock-stay',
          label: 'Estadía continua (Arribo a Zarpe)',
          labelEn: 'Continuous Berth Stay',
          unitLabel: 'LOA × hrs',
          calcMode: 'loa_hrs',
          rate: 9.99,
          qty: 1,
        },
      ],
    },
    {
      id: 'pda-pilotage',
      rubroId: 'port',
      code: 'COA-PILOT-01',
      provider: 'Cuerpo de Pilotos de Puerto',
      title: 'Practicaje (Pilot IN / OUT / Adicional)',
      pdfTitle: 'Pilotage Services',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'pilotaje',
      subItems: [
        {
          id: 'pilot-in',
          label: 'Pilot IN (Entrada)',
          labelEn: 'Pilot IN',
          unitLabel: 'GRT × factor',
          calcMode: 'grt_rate',
          rate: 0.564,
          qty: 1,
        },
        {
          id: 'pilot-out',
          label: 'Pilot OUT (Salida)',
          labelEn: 'Pilot OUT',
          unitLabel: 'GRT × factor',
          calcMode: 'grt_rate',
          rate: 0.564,
          qty: 1,
        },
        {
          id: 'pilot-shift',
          label: 'Servicio Distinto / Cambio Muelle',
          labelEn: 'Shifting / Extra Move',
          unitLabel: 'GRT × factor',
          calcMode: 'grt_rate',
          rate: 0.564,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-launch',
      rubroId: 'port',
      code: 'COA-LAUNCH-01',
      provider: 'Prestador Autorizado de Lanchaje',
      title: 'Servicio de Lancha (General / Entrada / Salida)',
      pdfTitle: 'Launch Services',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'lanchaje',
      subItems: [
        {
          id: 'launch-general',
          label: 'Lancha General (Piloto / Autoridades / Agencia)',
          labelEn: 'General Launch Services ( Pilot / Authorities )',
          unitLabel: 'Por paquete',
          calcMode: 'per_qty',
          rate: 75399.93,
          qty: 1,
        },
        {
          id: 'launch-in',
          label: 'Lancha Entrada',
          labelEn: 'Launch IN',
          unitLabel: 'Por viaje',
          calcMode: 'per_qty',
          rate: 25133.31,
          qty: 0,
        },
        {
          id: 'launch-out',
          label: 'Lancha Salida',
          labelEn: 'Launch OUT',
          unitLabel: 'Por viaje',
          calcMode: 'per_qty',
          rate: 25133.31,
          qty: 0,
        },
        {
          id: 'launch-extra',
          label: 'Lancha Adicional / Espera',
          labelEn: 'Additional Launch / Waiting',
          unitLabel: 'Por viaje',
          calcMode: 'per_qty',
          rate: 12500,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-towage',
      rubroId: 'port',
      code: 'COA-TUG-01',
      provider: 'Operador Autorizado de Remolque',
      title: 'Remolcadores (Entrada / Salida / Extra)',
      pdfTitle: 'Towage/Tugs Services',
      currency: 'MXN',
      vatPct: 16,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'remolcadores',
      subItems: [
        {
          id: 'tug-in',
          label: 'Remolque Entrada',
          labelEn: 'Tow IN',
          unitLabel: 'Tarifa × hrs',
          calcMode: 'tug_hrs',
          rate: 30239,
          qty: 1,
        },
        {
          id: 'tug-out',
          label: 'Remolque Salida',
          labelEn: 'Towage OUT',
          unitLabel: 'Tarifa × hrs',
          calcMode: 'tug_hrs',
          rate: 30239,
          qty: 1,
        },
        {
          id: 'tug-extra',
          label: 'Maniobra / Asistencia Extra',
          labelEn: 'Extra Tug Assistance',
          unitLabel: 'Tarifa × hrs',
          calcMode: 'tug_hrs',
          rate: 30239,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-lines',
      rubroId: 'port',
      code: 'COA-LINES-01',
      provider: 'Amarradores del Puerto',
      title: 'Amarre y Desamarre (Entrada / Salida / Por Cabos)',
      pdfTitle: 'Lines Services',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'amarradores',
      subItems: [
        {
          id: 'lines-in',
          label: 'Amarre Entrada',
          labelEn: 'Mooring IN',
          unitLabel: 'Por maniobra',
          calcMode: 'per_qty',
          rate: 1180.9,
          qty: 1,
        },
        {
          id: 'lines-out',
          label: 'Desamarre Salida',
          labelEn: 'Unmooring OUT',
          unitLabel: 'Por maniobra',
          calcMode: 'per_qty',
          rate: 1180.91,
          qty: 1,
        },
        {
          id: 'lines-per-rope',
          label: 'Por número de cabos',
          labelEn: 'Per Line / Rope',
          unitLabel: 'Por cabo',
          calcMode: 'per_qty',
          rate: 295,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-immigration',
      rubroId: 'port',
      code: 'COA-INM-01',
      provider: 'Instituto Nacional de Migración (INM)',
      title: 'Inspección Migración (Arribo / Despacho / Fondeadero / DNR)',
      pdfTitle: 'Immigration Inspection',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'inami',
      subItems: [
        {
          id: 'inm-arrival',
          label: 'Por Arribo',
          labelEn: 'Arrival',
          unitLabel: 'Por trámite',
          calcMode: 'per_qty',
          rate: 9245.96,
          qty: 1,
        },
        {
          id: 'inm-departure',
          label: 'Por Despacho',
          labelEn: 'Departure',
          unitLabel: 'Por trámite',
          calcMode: 'per_qty',
          rate: 9245.96,
          qty: 1,
        },
        {
          id: 'inm-anchorage',
          label: 'En Fondeadero',
          labelEn: 'At Anchorage',
          unitLabel: 'Por visita',
          calcMode: 'per_qty',
          rate: 6800,
          qty: 0,
        },
        {
          id: 'inm-dnr',
          label: 'DNR (Derecho No Residente)',
          labelEn: 'DNR Non-Resident Fee',
          unitLabel: 'Por persona (OFF)',
          calcMode: 'crew_off',
          rate: 860,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-sanitation',
      rubroId: 'port',
      code: 'COA-FUM-01',
      provider: 'Sanidad Internacional / COFEPRIS',
      title: 'Certificado / Inspección de Fumigación Sanitaria',
      pdfTitle: 'Health Dept / Fumigation Charge',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'sanidad',
      subItems: [
        {
          id: 'san-cert',
          label: 'Inspección / Certificado Sanidad',
          labelEn: 'Health Dept Inspection',
          unitLabel: 'Por servicio',
          calcMode: 'per_qty',
          rate: 13919.94,
          qty: 1,
        },
      ],
    },
    {
      id: 'pda-other-port',
      rubroId: 'port',
      code: 'COA-OTH-01',
      provider: 'Gastos Operativos Puerto',
      title: 'Otros Gastos Portuarios (Avisos y Transporte de Autoridades)',
      pdfTitle: 'Other Port Cost',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'oth-notices',
          label: 'Avisos y Transporte Autoridades',
          labelEn: 'Notices & Transport of Authorities',
          unitLabel: 'Por servicio',
          calcMode: 'per_qty',
          rate: 4059.94,
          qty: 1,
        },
      ],
    },
    {
      id: 'pda-customs',
      rubroId: 'port',
      code: 'COA-CUS-01',
      provider: 'Aduana Marítima / VUCEM',
      title: 'Documentación Aduana (Arribo / Zarpe VUCEM)',
      pdfTitle: 'Documentation Customs',
      currency: 'MXN',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'anam',
      subItems: [
        {
          id: 'cus-arrival',
          label: 'Por Arribo (VUCEM)',
          labelEn: 'Arrival Filing',
          unitLabel: 'Por trámite',
          calcMode: 'per_qty',
          rate: 2392.5,
          qty: 1,
        },
        {
          id: 'cus-sailing',
          label: 'Por Zarpe (VUCEM)',
          labelEn: 'Sailing Clearance',
          unitLabel: 'Por trámite',
          calcMode: 'per_qty',
          rate: 2392.49,
          qty: 1,
        },
      ],
    },

    // ======================== RUBRO 2: CREW CHARGES ========================
    {
      id: 'pda-crew-main',
      rubroId: 'crew',
      code: 'ISS-CREW-01',
      provider: 'Inchcape Shipping Services México',
      title: 'Crew Change (protocolo de embarque / desembarque)',
      pdfTitle: 'Protocol Embark / Disembark',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'crew',
      subItems: [
        {
          id: 'crew-on-signer',
          label: 'ON-Signers (Embarque)',
          labelEn: 'ON-Signers',
          unitLabel: 'USD / tripulante (ON)',
          calcMode: 'crew_on',
          rate: 100,
          qty: 0,
        },
        {
          id: 'crew-off-signer',
          label: 'OFF-Signers (Desembarque)',
          labelEn: 'OFF-Signers',
          unitLabel: 'USD / tripulante (OFF)',
          calcMode: 'crew_off',
          rate: 100,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-oktb',
      rubroId: 'crew',
      code: 'ISS-CREW-OKTB',
      provider: 'Inchcape Shipping Services México',
      title: 'Documents - ISSUE OKTB',
      pdfTitle: 'Documents - ISSUE OKTB',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'crew-oktb-on',
          label: 'ISSUE OKTB (ON-Signers)',
          labelEn: 'ISSUE OKTB',
          unitLabel: 'USD / ON-Signer',
          calcMode: 'crew_on',
          rate: 130,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-shore-pass',
      rubroId: 'crew',
      code: 'ISS-CREW-SP',
      provider: 'Instituto Nacional de Migración (INM)',
      title: 'Inmigration Crew Shore Pass',
      pdfTitle: 'Inmigration Crew Shore Pass',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'crew-shore-pass-off',
          label: 'Crew Shore Pass (OFF-Signers)',
          labelEn: 'Crew Shore Pass',
          unitLabel: 'USD / OFF-Signer',
          calcMode: 'crew_off',
          rate: 59.6,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-tr-local-on',
      rubroId: 'crew',
      code: 'ISS-CREW-TRL-ON',
      provider: 'Transporte Autorizado Puerto / Hotel',
      title: 'Transporte Local (ON-Signers)',
      pdfTitle: 'Local Transportation (ON-Signers)',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'tr-loc-on-1',
          label: 'hotel - immigration',
          labelEn: 'hotel - immigration',
          unitLabel: 'USD / ON-Signer / viaje',
          calcMode: 'crew_on',
          rate: 100,
          qty: 0,
        },
        {
          id: 'tr-loc-on-2',
          label: 'immigration - vessel',
          labelEn: 'immigration - vessel',
          unitLabel: 'USD / ON-Signer / viaje',
          calcMode: 'crew_on',
          rate: 100,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-tr-local-off',
      rubroId: 'crew',
      code: 'ISS-CREW-TRL-OFF',
      provider: 'Transporte Autorizado Puerto / Hotel',
      title: 'Transporte Local (OFF-Signers)',
      pdfTitle: 'Local Transportation (OFF-Signers)',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'tr-loc-off-1',
          label: 'vessel - immigration',
          labelEn: 'vessel - immigration',
          unitLabel: 'USD / OFF-Signer / viaje',
          calcMode: 'crew_off',
          rate: 100,
          qty: 0,
        },
        {
          id: 'tr-loc-off-2',
          label: 'immigration - hotel',
          labelEn: 'immigration - hotel',
          unitLabel: 'USD / OFF-Signer / viaje',
          calcMode: 'crew_off',
          rate: 100,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-tr-foraneo-on',
      rubroId: 'crew',
      code: 'ISS-CREW-TRF-ON',
      provider: 'Transporte Autorizado Aeropuerto',
      title: 'Transporte Foráneo (ON-Signers)',
      pdfTitle: 'Out-of-Town Transportation (ON-Signers)',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'tr-for-on-1',
          label: 'Airport Minatitlan - Coatzacoalcos city',
          labelEn: 'Airport Minatitlan - Coatzacoalcos city',
          unitLabel: 'USD / ON-Signer / viaje',
          calcMode: 'crew_on',
          rate: 120,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-tr-foraneo-off',
      rubroId: 'crew',
      code: 'ISS-CREW-TRF-OFF',
      provider: 'Transporte Autorizado Aeropuerto',
      title: 'Transporte Foráneo (OFF-Signers)',
      pdfTitle: 'Out-of-Town Transportation (OFF-Signers)',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'tr-for-off-1',
          label: 'Coatzacoalcos city - Airport Minatitlan',
          labelEn: 'Coatzacoalcos city - Airport Minatitlan',
          unitLabel: 'USD / OFF-Signer / viaje',
          calcMode: 'crew_off',
          rate: 120,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-crew-hotel-local',
      rubroId: 'crew',
      code: 'ISS-CREW-HTL',
      provider: 'Hotelería y Asistencia ISS',
      title: 'Hotel Acomodation Local Port',
      pdfTitle: 'Hotel Acomodation Local Port',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'crew-ht-local',
          label: 'Hotel + Alimentos (Local Port)',
          labelEn: 'Local Port Hotel + Meals',
          unitLabel: 'USD / tripulante / noche',
          calcMode: 'crew_total',
          rate: 180,
          qty: 0,
          nights: 1,
        },
      ],
    },
    {
      id: 'pda-crew-hotel-cdmx',
      rubroId: 'crew',
      code: 'ISS-CREW-HTMX',
      provider: 'Hotelería y Asistencia ISS',
      title: 'Assitance in Mexico city',
      pdfTitle: 'Assitance in Mexico city',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'crew-ht-cdmx',
          label: 'Asistencia Hotel + Alimentos (Mexico City)',
          labelEn: 'Mexico City Hotel + Meals',
          unitLabel: 'USD / tripulante / noche',
          calcMode: 'crew_total',
          rate: 290,
          qty: 0,
          nights: 1,
        },
      ],
    },

    // ======================== RUBRO 3: HUSBANDRY CHARGES ========================
    {
      id: 'pda-husbandry-main',
      rubroId: 'husbandry',
      code: 'ISS-HUSB-01',
      provider: 'Inchcape Shipping Services México',
      title: 'Husbandry (Inspectores / Técnicos / Visitas)',
      pdfTitle: 'Husbandry Attendance',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      tariffChapterMatch: 'husbandry',
      subItems: [
        {
          id: 'husb-inspectors',
          label: 'Asistencia Inspectores',
          labelEn: 'Surveyors / Inspectors Attendance',
          unitLabel: 'USD / persona (Inspectors)',
          calcMode: 'inspectors',
          rate: 180,
          qty: 0,
        },
        {
          id: 'husb-technicians',
          label: 'Asistencia Técnicos',
          labelEn: 'Technicians Attendance',
          unitLabel: 'USD / persona (Technicians)',
          calcMode: 'technicians',
          rate: 195,
          qty: 0,
        },
        {
          id: 'husb-visits',
          label: 'Visitas / Diligencias a Bordo',
          labelEn: 'Board Visits Coordination',
          unitLabel: 'USD / visita',
          calcMode: 'per_qty',
          rate: 120,
          qty: 0,
        },
      ],
    },
    {
      id: 'pda-husbandry-logistics',
      rubroId: 'husbandry',
      code: 'ISS-HUSB-LOG',
      provider: 'Logística y Hotelería ISS',
      title: 'Logística Husbandry (Transportes / Hotel)',
      pdfTitle: 'Husbandry Logistics',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      subItems: [
        {
          id: 'husb-tr-local',
          label: 'Transporte Local Husbandry',
          labelEn: 'Local Transport Husbandry',
          unitLabel: 'USD / servicio',
          calcMode: 'per_qty',
          rate: 85,
          qty: 0,
        },
        {
          id: 'husb-tr-out',
          label: 'Transporte Foráneo Husbandry',
          labelEn: 'Out-of-town Transport Husbandry',
          unitLabel: 'USD / servicio',
          calcMode: 'per_qty',
          rate: 260,
          qty: 0,
        },
        {
          id: 'husb-hotel',
          label: 'Asistencia Hotel Husbandry',
          labelEn: 'Hotel Assistance Husbandry',
          unitLabel: 'USD / noche',
          calcMode: 'per_qty',
          rate: 165,
          qty: 0,
        },
      ],
    },
    ...(
      [
        ['1012001', 'Refacciones / Repuestos', 'Spare Parts', 'Costo de compra o suministro de piezas y repuestos para maquinaria del buque.'],
        ['1012010', 'Almacenaje de refacciones', 'Spare Parts Storage Charges', 'Cobro por guarda o depósito temporal de refacciones antes de su entrega a bordo.'],
        ['1012011', 'Transporte de refacciones', 'Spare Parts Transport', 'Flete o traslado terrestre/local de refacciones hacia el puerto o terminal.'],
        ['1012013', 'Víveres y provisiones', 'Store Provsions', 'Suministro de alimentos y abarrotes para la tripulación a bordo.'],
        ['1012008', 'Entrega de provisiones / pertrechos', 'Store Delivery', 'Logística y maniobra de entrega física de víveres o suministros a bordo.'],
        ['1012015', 'Suministros navales (Ship chandler)', 'Ship Chandling Supplies', 'Provisión de insumos técnicos, ferretería, cabuyería, limpieza o seguridad.'],
        ['1005003', 'Agua potable / Agua dulce', 'Fresh Water', 'Suministro de agua potable al buque (por toma en muelle, pipa o lancha).'],
        ['1005007', 'Aceite lubricante', 'Lube Oil', 'Suministro de aceites lubricantes a granel o en tambores para el buque.'],
        ['1005010', 'Cartas náuticas', 'Nautical Charts', 'Suministro o actualización de cartas náuticas y publicaciones marítimas.'],
        ['1007000', 'Inspecciones / Peritajes', 'Inspections / SUrveys', 'Servicios generales de inspección técnica solicitados durante la escala.'],
        ['1007004', 'Inspector / Perito', 'Surveyor', 'Honorarios o servicio de un surveyor independiente.'],
        ['1007023', 'Cálculo / Inspección de calados (Draft survey)', 'Draft Survey', 'Medición de calados inicial y final para determinar el tonelaje de carga a granel.'],
        ['1007028', 'Inspección de casco y maquinaria', 'Hull & Machinery Survey', 'Peritaje técnico sobre el estado estructural del casco y maquinaria del buque.'],
        ['1007034', 'Inspección automotriz / vehicular', 'Automotive Inspection', 'Revisión o inspección técnica de vehículos/unidades (carga rodada o equipo).'],
        ['1007014', 'Buceo subacuático', 'Under Water Diving', 'Trabajos de buzos comerciales bajo el agua en casco, hélice o tomas de mar.'],
        ['1007045', 'Inspección subacuática', 'Under Water Inspection', 'Revisión subacuática (con buzos o ROV) del casco o apéndices del buque.'],
        ['1007008', 'Certificado de control de sanidad a bordo', 'Ship Sanitation Control Cert', 'Inspección sanitaria a bordo y emisión/renovación del certificado SSCEC / SSCC.'],
        ['1005015', 'Certificado de lastre', 'Ballast Certificate', 'Gestión o emisión de certificación relacionada con agua de lastre o lastrado.'],
        ['1004036', 'Despacho / Trámite aduanal', 'Custom Clearance', 'Gestión y liberación aduanal ante aduana (refacciones, suministros o carga).'],
        ['1002011', 'Cargos de transporte', 'Transport Charges', 'Traslados terrestres de personal (tripulantes, técnicos, superintendentes o gestiones).'],
        ['1005020', 'Mensajería / Paquetería', 'Courier', 'Envío o recepción urgente de documentos originales o paquetes operativos.'],
        ['1007013', 'Transporte de muestras', 'Transport of samples', 'Envío o traslado de muestras (combustible, aceite lubricante o carga) a laboratorio.'],
        ['1004008', 'Grabaje Removal', 'Grabaje Removal', 'Recolección y disposición certificada de basura y residuos del buque en puerto.'],
        ['1005004', 'Fumigation Charges', 'Fumigation Charges', 'Aplicación de fumigación a bodegas o carga por requisitos fitosanitarios o cuarentena.'],
        ['1009001', 'Maniobra portuaria / Estiba y alijo', 'Stevedoring', 'Trabajo de cuadrillas/estibadores para cargar o descargar mercancía del buque.'],
        ['1007019', 'Manejo y estiba de carga', 'Cargo Handling & Stowage', 'Operaciones de carga, descarga, acomodo y estiba a bordo o en terminal.'],
        ['1007020', 'Supervisión de trincado / amarre de carga', 'Cargo Lashing Supervision', 'Revisión y supervisión del trincado y sujeción de la carga a bordo.'],
        ['1009007', 'Renta de grúa / Montacargas', 'Crane / Forklift Hire', 'Alquiler de grúas o montacargas para maniobras en muelle o terminal.'],
        ['1009017', 'Derechos de carga / Muellaje de carga', 'Cargo Dues/ Wharfage', 'Cargos portuarios o de terminal por uso de muelle o paso de carga.'],
      ] as const
    ).map(
      ([code, titleEs, pdfTitle, desc]): PdaConcept => ({
        id: `pda-husb-${code}`,
        rubroId: 'husbandry',
        code,
        provider: desc,
        title: `${titleEs} (${pdfTitle})`,
        pdfTitle,
        currency: 'USD',
        vatPct: 0,
        active: false,
        mode: 'flat',
        flatCalcMode: 'per_qty',
        flatRate: 0,
        flatQty: 1,
        tariffChapterMatch: 'husbandry',
        subItems: [],
      })
    ),

    // ======================== RUBRO 4: AGENCY CHARGES ========================
    {
      id: 'pda-agency-fee',
      rubroId: 'agency',
      code: 'ISS-AGY-01',
      provider:
        'Tarifa base de agenciamiento por atender la escala completa del buque (despachos de entrada/salida, autoridades y coordinación portuaria).',
      title: 'Agency Fee',
      pdfTitle: 'Agency Fee',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'flat',
      flatCalcMode: 'fixed',
      flatRate: 3500,
      flatQty: 1,
      customRemarks: 'Basis vessel call attendance (72 hrs Port stay)',
      tariffChapterMatch: 'agenciamiento',
      subItems: [],
    },
    {
      id: 'pda-agency-extra-days',
      rubroId: 'agency',
      code: 'ISS-AGY-EXD',
      provider:
        'Cargo adicional cuando la estadía del buque en puerto excede los días base incluidos en la tarifa estándar.',
      title: 'Agency Fee - extra Days',
      pdfTitle: 'Other agency charges // Additional Days',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'flat',
      flatCalcMode: 'agency_extra_days',
      flatRate: 350,
      flatQty: 1,
      subItems: [],
    },
    {
      id: 'pda-agency-extra-event',
      rubroId: 'agency',
      code: 'ISS-AGY-EVT',
      provider:
        'Honorario extra cuando el buque realiza movimientos o enmiendas adicionales entre muelles o terminales dentro del mismo puerto.',
      title: 'Agency Fee - Extra Berth',
      pdfTitle: 'Other agency charges/Extra Berth/Anchorage',
      currency: 'USD',
      vatPct: 0,
      active: false,
      mode: 'flat',
      flatCalcMode: 'pct_agency',
      flatRate: 20,
      flatQty: 1,
      subItems: [],
    },
    {
      id: 'pda-agency-fuel',
      rubroId: 'agency',
      code: 'ISS-AGY-FUEL',
      provider:
        'Honorario genérico por gestiones administrativas u operativas extraordinarias no contempladas en los rubros estándar.',
      title: 'Other Agency Fee',
      pdfTitle: 'Other agency charges / Fuel Surcharge',
      currency: 'USD',
      vatPct: 0,
      active: true,
      mode: 'flat',
      flatCalcMode: 'fixed',
      flatRate: 100,
      flatQty: 1,
      subItems: [],
    },
    ...(
      [
        ['pda-ag-documentation-fee', 'ISS-AGY-DOC', 'Documentation Fee', 'Cargo por la elaboración, gestión y tramitación documental de la escala (manifiestos, despachos, certificados de puerto, SOF, etc.).', 'fixed'],
        ['pda-ag-permitting-fee', 'ISS-AGY-PRM', 'Permiting Fee', 'Honorario por gestionar permisos especiales ante autoridades marítimas, portuarias, migratorias o aduanales (ej. permisos de trabajo a bordo, navegación o fondeo).', 'fixed'],
        ['pda-ag-container-handling-fee', 'ISS-AGY-CNT', 'Container Handling Fee', 'Tarifa de coordinación por manejo, embarque, desembarque o gestión aduanal de contenedores vinculados al buque.', 'per_qty'],
        ['pda-ag-project-fee', 'ISS-AGY-PRJ', 'Project Fee', 'Honorario por atención a proyectos especiales, cargas sobredimensionadas (project cargo), diques secos u operaciones fuera de rutina.', 'per_qty'],
        ['pda-ag-transportation-fee', 'ISS-AGY-TRN', 'Agency Trasnportation Fee', 'Cargo por uso de vehículos y traslados terrestres del personal de la agencia (Boarding Agents) para atender al buque en terminales y autoridades.', 'per_qty'],
        ['pda-ag-partner-agency-fee', 'ISS-AGY-PRT', 'Partner AgencyFee', 'Honorario correspondiente a una sub-agencia o agencia asociada que ejecuta la atención local en nombre de la agencia principal o protectora.', 'per_qty'],
        ['pda-ag-husbandry-agency-fee', 'ISS-AGY-HAF', 'Husbandry Agency Fee', 'Tarifa base cuando se actúa exclusivamente como agente husbandry (atendiendo asuntos del armador/tripulación en paralelo al agente de los fletadores).', 'per_qty'],
        ['pda-ag-handling-technicians', 'ISS-AGY-TEC', 'Handling Fee Technicians', 'Honorario por coordinar el ingreso, permisos de acceso, transporte y embarque de técnicos, ingenieros o superintendentes externos.', 'per_qty'],
        ['pda-ag-documentation-delivery', 'ISS-AGY-DDL', 'Documentation Delivery Fee', 'Cargo por mensajería o entrega física a bordo de documentos originales del buque (certificados estatutarios, conocimientos de embarque, valija).', 'per_qty'],
        ['pda-ag-vetting-class', 'ISS-AGY-VET', 'Vetting/Class Co-Ordination Fee', 'Honorario por coordinar inspecciones de vetting (SIRE, CDI, RightShip) o visitas de inspectores de casas clasificadoras (ABS, DNV, Lloyd\'s).', 'per_qty'],
        ['pda-ag-ship-sanitation', 'ISS-AGY-SAN', 'Ship Sanitation Control Cert Fee', 'Cargo por gestionar la inspección sanitaria a bordo y emisión/renovación del Certificado de Control de Sanidad a Bordo (SSCEC / SSCC).', 'per_qty'],
        ['pda-ag-bunkering-fee', 'ISS-AGY-BNK', 'Bunkering Fee', 'Honorario por coordinar el suministro de combustible (bunker) o lubricantes a granel (ya sea por barcaza o pipa en muelle).', 'per_qty'],
        ['pda-ag-stores-provisions', 'ISS-AGY-STR', 'Strores / Provisions Fee', 'Cargo por coordinar la recepción, despacho aduanal y entrega a bordo de víveres, provisiones y pertrechos (ship chandler).', 'per_qty'],
        ['pda-ag-spare-parts', 'ISS-AGY-SPR', 'Spare Parts Agency Fee', 'Honorario por recepción, trámite aduanal, almacenaje y entrega a bordo de refacciones del buque (ship spares in transit).', 'per_qty'],
        ['pda-ag-garbage-removal', 'ISS-AGY-GRB', 'Garbage Removal Fee', 'Cargo por coordinar el retiro y disposición certificada de basura y residuos MARPOL del buque en puerto.', 'per_qty'],
        ['pda-ag-launch-hire', 'ISS-AGY-LNC', 'Launch Hire Cordination Fee', 'Honorario por coordinar y supervisar el servicio de lancha para traslado de personal, inspectores o suministros hacia el buque en fondeadero.', 'per_qty'],
        ['pda-ag-lube-oil-sample', 'ISS-AGY-OIL', 'Lube Oil SAmple Delivery Fee', 'Cargo por desembarcar muestras de aceite lubricante o combustible del buque y gestionar su envío por paquetería internacional a laboratorio.', 'per_qty'],
        ['pda-ag-nautical-charts', 'ISS-AGY-CHT', 'Nautical Charts Delivery Fee', 'Honorario por recepción, gestión aduanal y entrega a bordo de cartas náuticas o publicaciones marítimas actualizadas.', 'per_qty'],
        ['pda-ag-crew-change-handling', 'ISS-AGY-CRW', 'Crew Change Handling Agency Fee', 'Tarifa por coordinar el relevo de tripulación (trámites migratorios INM, aduana, traslados aeropuerto-hotel-buque y embarque/desembarque).', 'crew_total'],
        ['pda-ag-shore-leavers', 'ISS-AGY-SHL', 'Handling Fee Shore Leavers', 'Cargo por tramitar permisos de bajada a tierra (shore passes), transporte y control de retorno de tripulantes que salen de franco en puerto.', 'per_qty'],
        ['pda-ag-medical-attendance', 'ISS-AGY-MED', 'Medical Attendance Fee', 'Honorario por coordinar consultas médicas, traslados a hospitales/clínicas, estudios de laboratorio o atención dental para tripulantes.', 'per_qty'],
      ] as const
    ).map(
      ([id, code, label, desc, calcMode]): PdaConcept => ({
        id,
        rubroId: 'agency',
        code,
        provider: desc,
        title: label,
        pdfTitle: label,
        currency: 'USD',
        vatPct: 0,
        active: false,
        mode: 'flat',
        flatCalcMode: calcMode,
        flatRate: 0,
        flatQty: 1,
        tariffChapterMatch: 'agenciamiento',
        subItems: [],
      })
    ),
  ];
}

export function createDefaultPdaWorkspaceConfig(): PdaWorkspaceConfig {
  return {
    vesselTypes: [
      'Tanker / Chemical',
      'Crude / Aframax',
      'Gas Carrier (LPG/Ethane)',
      'Dry Bulk',
      'General Cargo / Steel',
      'Cargo Project / Heavylift',
      'Container',
      'Rail Ferry',
      'Offshore',
    ],
    purposes: [
      'DISCHARGE',
      'LOAD',
      'LOAD & DISCHARGE',
      'BUNKERING',
      'CREW CHANGE',
      'REPAIRS',
      'ANCHORAGE',
    ],
    products: [
      'VEG OIL',
      'CARGO PROJECT',
      'CAUSTIC SODA',
      'GASOLINE / DIESEL',
      'ETHANE / LPG',
      'DRY BULK / GRAIN',
      'STEEL COILS',
      'CONTAINERS',
      'METHANOL',
      'SULPHURIC ACID',
    ],
    rubros: DEFAULT_PDA_RUBROS.map((r) => ({ ...r })),
    fieldLabels: { ...DEFAULT_PDA_FIELD_LABELS },
    pdfSettings: {
      ...DEFAULT_PDA_PDF_SETTINGS,
      officeLines: [...DEFAULT_PDA_PDF_SETTINGS.officeLines],
      bankLines: [...DEFAULT_PDA_PDF_SETTINGS.bankLines],
    },
    defaultConcepts: createDefaultPdaConcepts(),
  };
}

export function createDefaultPdaFormData(defaultRoe = 19.5, defaultPortId = 'coatzacoalcos'): PdaFormData {
  return {
    product: 'VEG OIL',
    vesselType: 'Tanker / Chemical',
    purpose: 'DISCHARGE',
    portId: defaultPortId,
    terminalId: 'all',
    principal: 'TO BE ADVISED',
    clsClientId: 'cls-direct',
    invoiceNumber: 'PDA-COA-2026-001',
    vesselName: 'TBN 2',
    dwt: 32292,
    grt: 21296,
    loa: 174,
    beam: 27,
    quantity: 7000,
    quantityUnit: 'MT',
    opsRate: 150,
    opsRateUnit: 'MT/HR',
    portStayHours: 47,
    manualPortStay: false,
    tugHours: 2,
    roe: sanitizeRoe(defaultRoe),
    eta: 'TBAD',
    crewOn: 0,
    crewOff: 0,
    inspectors: 0,
    technicians: 0,
    visibility: {
      product: true,
      vesselType: true,
      purpose: true,
      port: true,
      terminal: true,
      principal: true,
      invoice: false,
      vessel: true,
      dwt: true,
      grt: true,
      loa: true,
      beam: true,
      quantity: true,
      opsRate: true,
      portStay: true,
      roe: true,
      eta: true,
    },
    enabledRubros: {
      port: true,
      crew: true,
      husbandry: true,
      agency: true,
    },
    customFields: [],
  };
}

export function isRubroEnabled(form: PdaFormData, rubroId: string): boolean {
  if (!form.enabledRubros) return true;
  return form.enabledRubros[rubroId] !== false;
}

export interface PdaFormulaVariableDef {
  token: string;
  label: string;
  group: 'crew' | 'row' | 'vessel';
  description: string;
}

export const PDA_FORMULA_VARIABLES: PdaFormulaVariableDef[] = [
  // Crew Change (Auto-enlace)
  { token: 'ON', label: 'ON-Signers', group: 'crew', description: 'Tripulantes que embarcan (Crew Change)' },
  { token: 'OFF', label: 'OFF-Signers', group: 'crew', description: 'Tripulantes que desembarcan (Crew Change)' },
  { token: 'CREW', label: 'ON + OFF', group: 'crew', description: 'Total tripulantes (ON + OFF)' },
  { token: 'INSPECTORS', label: 'Inspectors', group: 'crew', description: 'Inspectores / Surveyors (Crew Change)' },
  { token: 'TECHNICIANS', label: 'Technicians', group: 'crew', description: 'Técnicos / Supervisores (Crew Change)' },
  { token: 'PERSONAL', label: 'Total Personal', group: 'crew', description: 'Suma total (ON + OFF + INSPECTORS + TECHNICIANS)' },
  // Fila / Concepto actual
  { token: 'TARIFA', label: 'Tarifa', group: 'row', description: 'Tarifa unitaria de esta fila (alias: RATE)' },
  { token: 'CANT', label: 'Cant. Servicios', group: 'row', description: 'Cantidad / número de servicios en el desplegable' },
  { token: 'AGENCY_FEE', label: 'Agency Fee', group: 'row', description: 'Honorario base de Agenciamiento (USD)' },
  // Buque y Estadía
  { token: 'GRT', label: 'GRT / TRB', group: 'vessel', description: 'Gross Registered Tonnage del buque' },
  { token: 'DWT', label: 'DWT', group: 'vessel', description: 'Deadweight Tonnage del buque' },
  { token: 'LOA', label: 'LOA', group: 'vessel', description: 'Eslora total en metros' },
  { token: 'BEAM', label: 'Beam', group: 'vessel', description: 'Manga en metros' },
  { token: 'QTY', label: 'Cantidad Carga', group: 'vessel', description: 'Volumen / tonelaje de carga' },
  { token: 'OPS_RATE', label: 'Ops Rate', group: 'vessel', description: 'Ritmo operativo de carga/descarga' },
  { token: 'HRS', label: 'Port Stay (Hrs)', group: 'vessel', description: 'Horas efectivas de estadía en puerto' },
  { token: 'DAYS', label: 'Port Stay (Días)', group: 'vessel', description: 'Días efectivos de estadía en puerto' },
  { token: 'EXTRA_DAYS', label: 'Días >72h', group: 'vessel', description: 'Días adicionales después de 72 hrs' },
  { token: 'TUG_HRS', label: 'Hrs Remolque', group: 'vessel', description: 'Horas de remolcador configuradas' },
  { token: 'ROE', label: 'Tipo de Cambio', group: 'vessel', description: 'ROE MXN por USD' },
];

const CREW_FORMULA_TOKENS = new Set([
  'ON',
  'CREW_ON',
  'OFF',
  'CREW_OFF',
  'CREW',
  'CREW_TOTAL',
  'INSPECTORS',
  'INSP',
  'INSPECTORES',
  'TECHNICIANS',
  'TECH',
  'TECNICOS',
  'PERSONAL',
  'PERSONAS',
]);

const FORMULA_FUNCTIONS = new Set(['CEIL', 'FLOOR', 'ROUND', 'ABS', 'MAX', 'MIN']);

export function formulaUsesCrewVars(exprRaw?: string): boolean {
  const expr = (exprRaw || '').toUpperCase();
  if (!expr.trim()) return false;
  const ids = expr.match(/[A-Z_][A-Z0-9_]*/g);
  if (!ids) return false;
  return ids.some((id) => CREW_FORMULA_TOKENS.has(id));
}

export function buildPdaFormulaVars(params: {
  form: PdaFormData;
  rate: number;
  qty: number;
  effectivePortStayHours: number;
  effectivePortStayDays: number;
  extraDaysAfter72: number;
  baseAgencyFeeUsd: number;
}): Record<string, number> {
  const {
    form,
    rate,
    qty,
    effectivePortStayHours,
    effectivePortStayDays,
    extraDaysAfter72,
    baseAgencyFeeUsd,
  } = params;
  const safeRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;
  const safeQty = Number.isFinite(qty) && qty >= 0 ? qty : 0;
  const safeRoe = sanitizeRoe(form.roe);
  const on = Math.max(0, Number(form.crewOn) || 0);
  const off = Math.max(0, Number(form.crewOff) || 0);
  const insp = Math.max(0, Number(form.inspectors) || 0);
  const tech = Math.max(0, Number(form.technicians) || 0);
  const crew = on + off;
  const personal = crew + insp + tech;
  const tugHrs = Number(form.tugHours) || 2;

  return {
    TARIFA: safeRate,
    RATE: safeRate,
    CANT: safeQty,
    SERVICIOS: safeQty,
    SERVICES: safeQty,
    ON: on,
    CREW_ON: on,
    OFF: off,
    CREW_OFF: off,
    CREW: crew,
    CREW_TOTAL: crew,
    INSPECTORS: insp,
    INSP: insp,
    INSPECTORES: insp,
    TECHNICIANS: tech,
    TECH: tech,
    TECNICOS: tech,
    PERSONAL: personal,
    PERSONAS: personal,
    GRT: Number(form.grt) || 0,
    TRB: Number(form.grt) || 0,
    UAB: Number(form.grt) || 0,
    DWT: Number(form.dwt) || 0,
    LOA: Number(form.loa) || 0,
    BEAM: Number(form.beam) || 0,
    QTY: Number(form.quantity) || 0,
    CARGO: Number(form.quantity) || 0,
    OPS_RATE: Number(form.opsRate) || 0,
    HRS: effectivePortStayHours,
    PORT_STAY: effectivePortStayHours,
    STAY_HRS: effectivePortStayHours,
    DAYS: effectivePortStayDays,
    STAY_DAYS: effectivePortStayDays,
    EXTRA_DAYS: extraDaysAfter72,
    TUG_HRS: tugHrs,
    TUGHRS: tugHrs,
    ROE: safeRoe,
    AGENCY_FEE: Number(baseAgencyFeeUsd) || 0,
  };
}

export interface PdaFormulaValidationResult {
  valid: boolean;
  value: number;
  unknownVars: string[];
  error?: string;
}

/**
 * Validates and evaluates a custom PDA formula deterministically without eval/Function.
 * Supports +, -, *, /, parentheses, numeric literals, whitelisted math functions
 * (CEIL, FLOOR, ROUND, ABS, MAX, MIN), and all PDA/Crew Change variables.
 */
export function validateCustomFormula(
  exprRaw: string,
  vars: Record<string, number>
): PdaFormulaValidationResult {
  const expr = (exprRaw || '').trim();
  if (!expr) {
    return { valid: false, value: 0, unknownVars: [], error: 'Escribe una fórmula para calcular.' };
  }

  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/(),'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      let dots = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dots++;
        num += expr[i++];
      }
      if (dots > 1 || num === '.') {
        return { valid: false, value: 0, unknownVars: [], error: `Número inválido: "${num}"` };
      }
      tokens.push(num);
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) id += expr[i++];
      tokens.push(id.toUpperCase());
      continue;
    }
    return {
      valid: false,
      value: 0,
      unknownVars: [],
      error: `Carácter no permitido: "${ch}"`,
    };
  }

  const unknownVars: string[] = [];
  let syntaxError: string | undefined;
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '/') left = right === 0 ? 0 : left / right;
      else left = left * right;
    }
    return left;
  }

  function parseFactor(): number {
    const tok = peek();
    if (!tok) {
      syntaxError = syntaxError || 'Expresión incompleta.';
      return 0;
    }
    if (tok === '(') {
      consume();
      const v = parseExpr();
      if (peek() !== ')') {
        syntaxError = syntaxError || 'Falta cerrar un paréntesis ")".';
      } else {
        consume();
      }
      return v;
    }
    if (tok === '-') {
      consume();
      return -parseFactor();
    }
    if (tok === '+') {
      consume();
      return parseFactor();
    }
    if (tok === ')' || tok === ',' || tok === '*' || tok === '/') {
      syntaxError = syntaxError || `Token inesperado "${tok}".`;
      consume();
      return 0;
    }
    consume();
    if (/^[0-9.]+$/.test(tok)) {
      const n = parseFloat(tok);
      return Number.isFinite(n) ? n : 0;
    }

    // Function call e.g. CEIL(ON / 4), MAX(TARIFA * GRT, 5000)
    if (FORMULA_FUNCTIONS.has(tok) && peek() === '(') {
      consume(); // '('
      const args: number[] = [];
      if (peek() === ')') {
        syntaxError = syntaxError || `La función ${tok}() requiere al menos un argumento.`;
        consume();
        return 0;
      }
      args.push(parseExpr());
      while (peek() === ',') {
        consume();
        args.push(parseExpr());
      }
      if (peek() !== ')') {
        syntaxError = syntaxError || `Falta cerrar paréntesis en ${tok}(...).`;
      } else {
        consume();
      }
      switch (tok) {
        case 'CEIL':
          return Math.ceil(args[0] ?? 0);
        case 'FLOOR':
          return Math.floor(args[0] ?? 0);
        case 'ROUND':
          return Math.round(args[0] ?? 0);
        case 'ABS':
          return Math.abs(args[0] ?? 0);
        case 'MAX':
          return Math.max(...args);
        case 'MIN':
          return Math.min(...args);
        default:
          return 0;
      }
    }

    if (Object.prototype.hasOwnProperty.call(vars, tok)) {
      return vars[tok];
    }
    if (!unknownVars.includes(tok)) unknownVars.push(tok);
    return 0;
  }

  const out = parseExpr();
  if (pos < tokens.length && !syntaxError) {
    syntaxError = `Token inesperado "${tokens[pos]}". ¿Falta un operador (*, +, -, /)?`;
  }

  if (syntaxError) {
    return { valid: false, value: 0, unknownVars, error: syntaxError };
  }
  if (unknownVars.length > 0) {
    return {
      valid: false,
      value: 0,
      unknownVars,
      error: `Variable no reconocida: ${unknownVars.join(', ')}`,
    };
  }
  if (!Number.isFinite(out)) {
    return { valid: false, value: 0, unknownVars: [], error: 'Resultado numérico inválido.' };
  }
  return {
    valid: true,
    value: out >= 0 ? round2(out) : 0,
    unknownVars: [],
  };
}

/**
 * Safe deterministic formula evaluator for custom PDA formulas.
 * Supports +, -, *, /, parentheses, math functions (CEIL, FLOOR, ROUND, ABS, MAX, MIN),
 * numeric literals, and all whitelisted maritime & Crew Change variables.
 */
export function evaluateSafeCustomFormula(
  exprRaw: string,
  vars: Record<string, number>
): number {
  const res = validateCustomFormula(exprRaw, vars);
  return res.valid ? res.value : 0;
}

export function getCalcModeShortLabel(mode: PdaSubItemCalcMode): string {
  switch (mode) {
    case 'fixed':
      return 'Cuota fija';
    case 'per_qty':
      return 'Por servicio';
    case 'grt_rate':
      return 'GRT × factor';
    case 'loa_hrs':
      return 'LOA × factor × hrs';
    case 'tug_hrs':
      return 'Tarifa × hrs remolque';
    case 'crew_on':
      return 'ON-Signers × tarifa';
    case 'crew_off':
      return 'OFF-Signers × tarifa';
    case 'crew_total':
      return '(ON + OFF) × tarifa';
    case 'inspectors':
      return 'Inspectors × tarifa';
    case 'technicians':
      return 'Technicians × tarifa';
    case 'agency_extra_days':
      return 'Días adicionales (>72h)';
    case 'pct_agency':
      return '% Honorarios Agencia';
    case 'custom_formula':
      return 'Fórmula libre';
    default:
      return 'Por servicio';
  }
}

export function getEffectiveSubItemQty(sub: PdaSubItem, form: PdaFormData): {
  qty: number;
  isAutoLinkedCrew: boolean;
} {
  if (!sub.manualQtyOverride) {
    if (sub.calcMode === 'crew_on') return { qty: Math.max(0, form.crewOn || 0), isAutoLinkedCrew: true };
    if (sub.calcMode === 'crew_off') return { qty: Math.max(0, form.crewOff || 0), isAutoLinkedCrew: true };
    if (sub.calcMode === 'crew_total') {
      return {
        qty: Math.max(0, (form.crewOn || 0) + (form.crewOff || 0)),
        isAutoLinkedCrew: true,
      };
    }
    if (sub.calcMode === 'inspectors') return { qty: Math.max(0, form.inspectors || 0), isAutoLinkedCrew: true };
    if (sub.calcMode === 'technicians') return { qty: Math.max(0, form.technicians || 0), isAutoLinkedCrew: true };
  }
  const isCustomCrewLinked =
    sub.calcMode === 'custom_formula' && formulaUsesCrewVars(sub.customFormula);
  return { qty: Math.max(0, Number(sub.qty) || 0), isAutoLinkedCrew: isCustomCrewLinked };
}

export function computeEffectivePortStayHours(form: PdaFormData): {
  hours: number;
  days: number;
} {
  let hours = Math.max(0, Number(form.portStayHours) || 0);
  if (!form.manualPortStay && form.quantity > 0 && form.opsRate > 0) {
    hours = Math.ceil(form.quantity / form.opsRate);
  }
  const days = Math.max(1, Math.ceil(hours / 24));
  return { hours, days };
}

function buildDynamicRemarks(
  concept: PdaConcept,
  computedSubs: PdaComputedSubItem[],
  form: PdaFormData,
  effectiveStayHours: number
): string {
  if (concept.customRemarks && concept.customRemarks.trim()) {
    return concept.customRemarks.trim();
  }

  const vatSuffix = concept.vatPct > 0 ? ` x ${(1 + concept.vatPct / 100).toFixed(2)} VAT` : '';
  const activeSubs = computedSubs.filter(
    (s) => s.amountNative > 0 && (s.effectiveQty > 0 || s.subItem.calcMode === 'custom_formula')
  );

  const pad2 = (n: number) => String(Math.max(0, Math.round(n))).padStart(2, '0');
  const fmtTariffRate = (r: number) => {
    const rounded = Math.round(r * 10000) / 10000;
    return Number.isInteger(rounded)
      ? rounded.toLocaleString('en-US')
      : rounded.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 4 });
  };
  const fmtRateCompact = (r: number) => {
    const rounded = Math.round(r * 100) / 100;
    return Number.isInteger(rounded)
      ? rounded.toLocaleString('en-US')
      : rounded.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  };

  if (concept.mode === 'flat') {
    if (concept.id === 'pda-ag-husbandry-agency-fee') {
      return `Husbandry Services${vatSuffix}`;
    }
    if (concept.id === 'pda-ag-crew-change-handling') {
      const rate = concept.flatRate ?? 0;
      const on = Math.max(0, Number(form.crewOn) || 0);
      const off = Math.max(0, Number(form.crewOff) || 0);
      const crewParts: string[] = [];
      if (on > 0) crewParts.push(`( ${pad2(on)} ) ON signer`);
      if (off > 0) crewParts.push(`( ${pad2(off)} ) OFF signer`);
      const crewText =
        crewParts.length > 0 ? crewParts.join(' / ') : '( 00 ) ON signer / ( 00 ) OFF signer';
      return `${concept.currency} ( $ ${fmtTariffRate(rate)} ) per crew ${crewText}${vatSuffix}`;
    }
    if (concept.flatCalcMode === 'custom_formula' && concept.flatCustomFormula?.trim()) {
      return `${concept.flatCustomFormula.trim()}${vatSuffix}`;
    }
    if (concept.flatCalcMode === 'agency_extra_days') {
      const extraDays = Math.max(0, Math.ceil((effectiveStayHours - 72) / 24));
      return `${concept.currency} $${(concept.flatRate ?? 350).toLocaleString('en-US')} Per day after 72 Hrs port stay (${extraDays} extra days)`;
    }
    if (concept.flatCalcMode === 'pct_agency') {
      return `${concept.flatRate ?? 20}% Agency Fee per additional event ( If any )`;
    }
    if (concept.id === 'pda-agency-extra-event') {
      return `${concept.currency} $${(concept.flatRate ?? 0).toLocaleString('en-US')} per additional berth / event ( If any )`;
    }
    if (concept.id === 'pda-agency-fuel') {
      return `Other Agency Fee / Fuel Surcharge ${concept.currency} $${(concept.flatRate ?? 100).toLocaleString('en-US')}`;
    }
    if (concept.flatCalcMode === 'per_qty' && (concept.flatRate ?? 0) > 0 && (concept.flatQty ?? 1) > 1) {
      return `${concept.currency} $${(concept.flatRate ?? 0).toLocaleString('en-US')} x (${concept.flatQty ?? 1}) · ${concept.provider || concept.pdfTitle || concept.title}${vatSuffix}`;
    }
    return concept.provider || concept.title;
  }

  // Special smart remarks matching the official PDF & screenshots
  if (concept.id === 'pda-harbor-master' && activeSubs.length > 0) {
    const allExtra = activeSubs.every((s) => s.subItem.scheduleType === 'extraordinario');
    const anyExtra = activeSubs.some((s) => s.subItem.scheduleType === 'extraordinario');
    const parts = activeSubs.map((s) => {
      const base = s.subItem.labelEn || s.subItem.label;
      if (anyExtra && !allExtra && s.subItem.scheduleType === 'extraordinario') {
        return `${base} (Extra-Ord)`;
      }
      return base;
    });
    const suffix = allExtra ? ' (Extra-Ordinary)' : '';
    return `Harbor Master Authorization ${parts.join(' + ')}${suffix}.${vatSuffix}`;
  }

  if (concept.id === 'pda-port-dues') {
    const fixed = activeSubs.find((s) => s.subItem.calcMode === 'fixed');
    const variable = activeSubs.find((s) => s.subItem.calcMode === 'grt_rate');
    if (fixed && variable) {
      return `GRT x ( ${variable.subItem.rate} ) Harbour Factor + ${concept.currency} ( $${Math.round(fixed.subItem.rate).toLocaleString('en-US')} ) Tariff 2026${vatSuffix}`;
    }
  }

  if (concept.id === 'pda-dockage') {
    const dock = activeSubs.find((s) => s.subItem.calcMode === 'loa_hrs');
    if (dock) {
      return `LOA x ( ${dock.subItem.rate} ) Factor 2026 x ( ${effectiveStayHours} ) Hrs${vatSuffix}`;
    }
  }

  if (concept.id === 'pda-pilotage' && activeSubs.length > 0) {
    const totalMoves = activeSubs.reduce((acc, s) => acc + s.effectiveQty, 0);
    const rate = activeSubs[0].subItem.rate;
    const moveLabels = activeSubs
      .map((s) => {
        if (s.subItem.id === 'pilot-in') return 'Pilot IN';
        if (s.subItem.id === 'pilot-out') return 'Pilot OUT';
        return (s.subItem.labelEn || s.subItem.label || '').trim();
      })
      .filter(Boolean)
      .join(' / ');
    return `${concept.currency} ( ${fmtTariffRate(rate)} ) x (${totalMoves}) // ${moveLabels}${vatSuffix}`;
  }

  if (concept.id === 'pda-launch' && activeSubs.length > 0) {
    const launchLabels = activeSubs
      .map((s) => {
        if (s.subItem.id === 'launch-general') {
          return 'General Launch Services ( Pilot / Authorities )';
        }
        return (s.subItem.labelEn || s.subItem.label || '').trim();
      })
      .filter(Boolean)
      .join(' / ');
    return `${launchLabels}${vatSuffix}`;
  }

  if (concept.id === 'pda-towage' && activeSubs.length > 0) {
    const summary = activeSubs
      .map((s) => `${s.subItem.labelEn || s.subItem.label} (${s.effectiveQty})`)
      .join(' + ');
    return `${summary} · ${form.tugHours} Hrs${vatSuffix}`;
  }

  if (concept.id === 'pda-lines' && activeSubs.length > 0) {
    const rate = activeSubs[0].subItem.rate;
    const actionLabels = activeSubs
      .map((s) => {
        if (s.subItem.id === 'lines-in') return 'Mooring';
        if (s.subItem.id === 'lines-out') return 'Unmooring';
        return (s.subItem.labelEn || s.subItem.label || '').trim();
      })
      .filter(Boolean)
      .join(' // ');
    return `GRT x ${concept.currency} ( ${fmtTariffRate(rate)} ) x ${actionLabels}${vatSuffix}`;
  }

  if (concept.id === 'pda-sanitation' && activeSubs.length > 0) {
    const extraSan = activeSubs
      .filter((s) => s.subItem.id !== 'san-cert')
      .map((s) => (s.subItem.labelEn || s.subItem.label || '').trim())
      .filter(Boolean);
    const extraSuffix = extraSan.length > 0 ? ` + ${extraSan.join(' + ')}` : '';
    return `As per Health Department is mandatory${extraSuffix}${vatSuffix}`;
  }

  if (concept.id === 'pda-other-port' && activeSubs.length > 0) {
    const names = activeSubs
      .map((s) => (s.subItem.labelEn || s.subItem.label || '').trim())
      .filter(Boolean)
      .join(' + ');
    return `${names}${vatSuffix}`;
  }

  if (concept.id === 'pda-customs' && activeSubs.length > 0) {
    const totalQty = activeSubs.reduce((acc, s) => acc + s.effectiveQty, 0);
    const rate = activeSubs[0].subItem.rate;
    const dirs = activeSubs
      .map((s) => {
        if (s.subItem.id === 'cus-arrival') return 'IN';
        if (s.subItem.id === 'cus-sailing') return 'OUT';
        return (s.subItem.labelEn || s.subItem.label || '').trim();
      })
      .filter(Boolean)
      .join('//');
    return `${concept.currency} ( ${fmtTariffRate(rate)} ) x (${totalQty}) ${dirs} Electronic Cargo Manifest Transmission to Custom${vatSuffix}`;
  }

  if (concept.id === 'pda-crew-main') {
    const source = activeSubs.length > 0 ? activeSubs : computedSubs;
    if (source.length > 0) {
      const totalCrew = source.reduce((acc, s) => acc + s.effectiveQty, 0);
      const uniqueRates = new Set(source.map((s) => Math.round(s.subItem.rate * 100) / 100));
      if (uniqueRates.size <= 1) {
        const rate = source[0].subItem.rate;
        return `${concept.currency} ( $ ${fmtTariffRate(rate)} ) x ( ${pad2(totalCrew)} ) crew member protocol${vatSuffix}`;
      }
      const splitRates = source
        .map((s) => {
          const dir = s.subItem.id === 'crew-off-signer' ? 'OFF' : 'ON';
          return `${concept.currency} ( $ ${fmtTariffRate(s.subItem.rate)} ) x ( ${pad2(s.effectiveQty)} ) ${dir}`;
        })
        .join(' / ');
      return `${splitRates} crew member protocol${vatSuffix}`;
    }
  }

  if (concept.id === 'pda-crew-oktb') {
    const primary = activeSubs[0] || computedSubs[0];
    if (primary) {
      return `Based in OKTB for ( ${pad2(primary.effectiveQty)} ) ON signer / ${concept.currency} ( $ ${fmtRateCompact(primary.subItem.rate)} ) per crew${vatSuffix}`;
    }
  }

  if (concept.id === 'pda-crew-shore-pass') {
    const primary = activeSubs[0] || computedSubs[0];
    if (primary) {
      return `Based in ( ${pad2(primary.effectiveQty)} ) OFF signer / ${concept.currency} ( $ ${fmtRateCompact(primary.subItem.rate)} ) +-per crew${vatSuffix}`;
    }
  }

  if (
    concept.id === 'pda-crew-tr-local-on' ||
    concept.id === 'pda-crew-tr-local-off' ||
    concept.id === 'pda-crew-tr-foraneo-on' ||
    concept.id === 'pda-crew-tr-foraneo-off'
  ) {
    const isOff =
      concept.id === 'pda-crew-tr-local-off' || concept.id === 'pda-crew-tr-foraneo-off';
    const routesSource = activeSubs.length > 0 ? activeSubs : computedSubs;
    if (routesSource.length > 0) {
      const rate = routesSource[0].subItem.rate;
      const crewCount = Math.max(...routesSource.map((r) => r.effectiveQty), 0);
      const tripCount = routesSource.length;
      const routeNames = routesSource
        .map((r) => (r.subItem.labelEn || r.subItem.label || '').trim())
        .filter(Boolean)
        .join(' / ');
      const signerLabel = isOff ? 'OFF signer' : 'ON signer';
      return `${concept.currency} ( $ ${fmtRateCompact(rate)} ) Per Crew per Trip (${tripCount}) - Based in ( ${pad2(crewCount)} ) ${signerLabel} ( ${routeNames} )${vatSuffix}`;
    }
  }

  if (concept.id === 'pda-crew-hotel-local' || concept.id === 'pda-crew-hotel-cdmx') {
    const primary = activeSubs[0] || computedSubs[0];
    if (primary) {
      const nights =
        typeof primary.subItem.nights === 'number' && Number.isFinite(primary.subItem.nights)
          ? Math.max(0, primary.subItem.nights)
          : 1;
      const nightWord = nights === 1 ? 'nigth' : 'nights';
      return `Based in ${nights} ${nightWord} + meals for ( ${pad2(primary.effectiveQty)} ) crew ${concept.currency}( $ ${fmtRateCompact(primary.subItem.rate)} ) per day ( if any )${vatSuffix}`;
    }
  }

  if (activeSubs.length === 0) {
    if (concept.subItems.length > 0) {
      return concept.subItems
        .slice(0, 3)
        .map((s) => s.labelEn || s.label)
        .join(' / ');
    }
    return concept.provider || '';
  }

  return (
    activeSubs
      .map((s) => {
        const name = s.subItem.labelEn || s.subItem.label;
        if (s.subItem.calcMode === 'custom_formula' && s.subItem.customFormula?.trim()) {
          return s.effectiveQty > 0
            ? `${name} (${s.effectiveQty}) [${s.subItem.customFormula.trim()}]`
            : `${name} [${s.subItem.customFormula.trim()}]`;
        }
        return `${name} (${s.effectiveQty})`;
      })
      .join(' + ') + vatSuffix
  );
}

/**
 * Computes all PDA rubros, concepts, sub-items, VAT, USD/MXN conversions, and dynamic remarks.
 */
export function calculatePda(
  form: PdaFormData,
  concepts: PdaConcept[],
  rubros: PdaRubroConfig[]
): PdaCalculationResult {
  const safeRoe = sanitizeRoe(form.roe);
  const { hours: effectivePortStayHours, days: effectivePortStayDays } =
    computeEffectivePortStayHours(form);
  const extraDaysAfter72 = Math.max(0, Math.ceil((effectivePortStayHours - 72) / 24));

  // First pass: find base Agency Fee in USD (needed for pct_agency items like Extra Berth 20%)
  const agencyFeeConcept = concepts.find(
    (c) => c.id === 'pda-agency-fee' || (c.rubroId === 'agency' && c.flatCalcMode === 'fixed')
  );
  const baseAgencyFeeUsd = agencyFeeConcept
    ? agencyFeeConcept.mode === 'flat'
      ? (agencyFeeConcept.flatRate ?? 3500) * (agencyFeeConcept.flatQty ?? 1)
      : agencyFeeConcept.subItems.reduce((acc, s) => acc + s.rate * s.qty, 0)
    : 3500;

  const evalSingleCalc = (
    calcMode: PdaSubItemCalcMode,
    rate: number,
    qty: number,
    customFormula?: string
  ): number => {
    const safeRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;
    const safeQty = Number.isFinite(qty) && qty >= 0 ? qty : 0;
    if (safeQty === 0 && calcMode !== 'custom_formula') return 0;

    switch (calcMode) {
      case 'fixed':
      case 'per_qty':
      case 'crew_on':
      case 'crew_off':
      case 'crew_total':
      case 'inspectors':
      case 'technicians':
        return round2(safeRate * safeQty);
      case 'grt_rate':
        return round2((form.grt || 0) * safeRate * safeQty);
      case 'loa_hrs':
        return round2((form.loa || 0) * safeRate * effectivePortStayHours * safeQty);
      case 'tug_hrs':
        return round2(safeRate * (form.tugHours || 2) * safeQty);
      case 'agency_extra_days':
        return round2(safeRate * extraDaysAfter72 * safeQty);
      case 'pct_agency':
        return round2(baseAgencyFeeUsd * (safeRate / 100) * safeQty);
      case 'custom_formula': {
        const vars = buildPdaFormulaVars({
          form,
          rate: safeRate,
          qty: safeQty,
          effectivePortStayHours,
          effectivePortStayDays,
          extraDaysAfter72,
          baseAgencyFeeUsd,
        });
        return evaluateSafeCustomFormula(customFormula || 'TARIFA * CANT', vars);
      }
      default:
        return round2(safeRate * safeQty);
    }
  };

  const toDual = (nativeAmount: number, currency: 'USD' | 'MXN') => {
    if (currency === 'USD') {
      return { usd: round2(nativeAmount), mxn: round2(nativeAmount * safeRoe) };
    }
    return { mxn: round2(nativeAmount), usd: round2(nativeAmount / safeRoe) };
  };

  const computedConcepts: PdaComputedConcept[] = concepts.map((concept) => {
    const vatMult = 1 + Math.max(0, Number(concept.vatPct) || 0) / 100;

    if (concept.mode === 'breakdown' && concept.subItems.length > 0) {
      const subItems: PdaComputedSubItem[] = concept.subItems.map((sub) => {
        const { qty: effectiveQty, isAutoLinkedCrew } = getEffectiveSubItemQty(sub, form);
        const rawBase = evalSingleCalc(sub.calcMode, sub.rate, effectiveQty, sub.customFormula);
        const nightsMult =
          typeof sub.nights === 'number' && Number.isFinite(sub.nights)
            ? Math.max(0, sub.nights)
            : 1;
        const rawNative =
          sub.calcMode === 'custom_formula' ? rawBase : round2(rawBase * nightsMult);
        const withVatNative = round2(rawNative * vatMult);
        const dual = toDual(withVatNative, concept.currency);
        return {
          subItem: sub,
          effectiveQty,
          isAutoLinkedCrew,
          amountNative: rawNative,
          amountUsd: dual.usd,
          amountMxn: dual.mxn,
        };
      });

      const subtotalNativeBeforeVat = round2(
        subItems.reduce((acc, s) => acc + s.amountNative, 0)
      );
      const vatNative = round2(subtotalNativeBeforeVat * (vatMult - 1));
      const totalNative = round2(subtotalNativeBeforeVat + vatNative);
      const dual = toDual(totalNative, concept.currency);

      return {
        concept,
        subItems,
        subtotalNativeBeforeVat,
        vatNative,
        totalNative,
        totalUsd: concept.active ? dual.usd : 0,
        totalMxn: concept.active ? dual.mxn : 0,
        remarks: buildDynamicRemarks(concept, subItems, form, effectivePortStayHours),
      };
    }

    // Flat concept mode (e.g. Agency Fee, Additional Days, Fuel Surcharge, Crew Change Handling)
    const flatMode = concept.flatCalcMode || 'fixed';
    const flatRate = Number(concept.flatRate) || 0;
    const rawFlatQty = concept.flatQty !== undefined ? Number(concept.flatQty) : 1;
    const flatQty =
      flatMode === 'crew_on'
        ? Math.max(0, Number(form.crewOn) || 0)
        : flatMode === 'crew_off'
          ? Math.max(0, Number(form.crewOff) || 0)
          : flatMode === 'crew_total'
            ? Math.max(0, (Number(form.crewOn) || 0) + (Number(form.crewOff) || 0))
            : flatMode === 'inspectors'
              ? Math.max(0, Number(form.inspectors) || 0)
              : flatMode === 'technicians'
                ? Math.max(0, Number(form.technicians) || 0)
                : rawFlatQty;
    const subtotalNativeBeforeVat = evalSingleCalc(
      flatMode,
      flatRate,
      flatQty,
      concept.flatCustomFormula
    );
    const vatNative = round2(subtotalNativeBeforeVat * (vatMult - 1));
    const totalNative = round2(subtotalNativeBeforeVat + vatNative);
    const dual = toDual(totalNative, concept.currency);

    return {
      concept,
      subItems: [],
      subtotalNativeBeforeVat,
      vatNative,
      totalNative,
      totalUsd: concept.active ? dual.usd : 0,
      totalMxn: concept.active ? dual.mxn : 0,
      remarks: buildDynamicRemarks(concept, [], form, effectivePortStayHours),
    };
  });

  const computedRubros: PdaComputedRubro[] = rubros.map((rubro) => {
    const enabled = isRubroEnabled(form, rubro.id);
    const rubroConcepts = computedConcepts.filter((c) => c.concept.rubroId === rubro.id);
    const subtotalUsd = enabled
      ? round2(rubroConcepts.reduce((acc, c) => acc + (c.concept.active ? c.totalUsd : 0), 0))
      : 0;
    const subtotalMxn = enabled
      ? round2(rubroConcepts.reduce((acc, c) => acc + (c.concept.active ? c.totalMxn : 0), 0))
      : 0;
    return {
      rubro,
      enabled,
      concepts: rubroConcepts,
      subtotalUsd,
      subtotalMxn,
    };
  });

  const grandTotalUsd = round2(computedRubros.reduce((acc, r) => acc + r.subtotalUsd, 0));
  const grandTotalMxn = round2(computedRubros.reduce((acc, r) => acc + r.subtotalMxn, 0));

  return {
    rubros: computedRubros,
    effectivePortStayHours,
    effectivePortStayDays,
    grandTotalUsd,
    grandTotalMxn,
  };
}

function normMatchText(raw: string | null | undefined): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-/_.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTariffSource(t: TariffRecord, labelFallback?: string): string {
  const scope =
    t.tariffCategory === 'cls'
      ? t.clsClientId && t.clsClientId !== 'cls-direct'
        ? `CLS ${t.clsClientName || t.clsClientId}`
        : t.chapter || 'Tarifario'
      : t.terminalName
        ? `${t.portName || 'Puerto'} · ${t.terminalName}`
        : t.portName || 'Tarifario Oficial';
  const name = t.optic || t.conceptEs || labelFallback || t.chapter;
  return `${scope}: ${name}`;
}

function scoreTariffForVesselType(t: TariffRecord, vesselType: string): number {
  const vt = normMatchText(vesselType);
  const text = normMatchText(`${t.conceptEs} ${t.conceptEn} ${t.conditionNote} ${t.description}`);
  if (!text) return 0;

  const isTanker = /\b(tanker|crude|aframax|gas|chemical|petrol|lpg|lng|oil)/.test(vt);
  const isCarCarrier = /\b(car carrier|ro ro|roro|vehicle|vehicul)/.test(vt);
  const isCruise = /\b(crucer|cruise|passenger|pasajer)/.test(vt);
  const isContainer = /\b(container|contenedor)/.test(vt);

  const tTanker = /\b(petroler|tanque|quimiqu|gas|crude|tanker)/.test(text);
  const tCarCarrier = /\b(car carrier|ro ro|roro|vehicul)/.test(text);
  const tCruise = /\b(crucer|cruise|pasajer)/.test(text);
  const tContainer = /\b(contenedor|container)/.test(text);
  const tGeneral = /\b(general|comercial|todas|altura|carga)/.test(text);

  if (isTanker) {
    if (tTanker) return 20;
    if (tGeneral) return 6;
    if (tCarCarrier || tCruise) return -10;
    return 0;
  }
  if (isCarCarrier) {
    if (tCarCarrier) return 20;
    if (tGeneral) return 6;
    if (tTanker || tCruise) return -10;
    return 0;
  }
  if (isCruise) {
    if (tCruise) return 20;
    if (tGeneral) return 6;
    if (tTanker || tCarCarrier) return -10;
    return 0;
  }
  if (isContainer) {
    if (tContainer) return 20;
    if (tGeneral) return 8;
    if (tTanker || tCarCarrier || tCruise) return -10;
    return 0;
  }
  // General Cargo, Dry Bulk, Cargo Project, Rail Ferry, Offshore
  if (tGeneral && !tTanker && !tCarCarrier && !tCruise) return 15;
  if (tTanker || tCarCarrier || tCruise) return -10;
  return 2;
}

function pickBestPortTariff(
  list: TariffRecord[],
  grt: number,
  vesselType: string
): TariffRecord | undefined {
  if (list.length === 0) return undefined;
  const trbMatched = list.filter((t) => matchTrbBracket(t.conceptEs, grt));
  const pool = trbMatched.length > 0 ? trbMatched : list;
  if (pool.length === 1) return pool[0];

  let best = pool[0];
  let bestScore = scoreTariffForVesselType(best, vesselType);
  for (let i = 1; i < pool.length; i++) {
    const sc = scoreTariffForVesselType(pool[i], vesselType);
    if (sc > bestScore) {
      bestScore = sc;
      best = pool[i];
    }
  }
  return best;
}

function upsertSubItem(
  subItems: PdaSubItem[],
  id: string,
  createDefault: () => PdaSubItem,
  patch: Partial<PdaSubItem>
): PdaSubItem[] {
  const idx = subItems.findIndex((s) => s.id === id);
  if (idx >= 0) {
    const next = [...subItems];
    next[idx] = { ...next[idx], ...patch };
    return next;
  }
  return [...subItems, { ...createDefault(), ...patch }];
}

/**
 * Infers the best PDA calcMode from a Tarifario record's unitBase / formulaExpr.
 */
export function inferPdaCalcModeFromTariff(t: TariffRecord): {
  calcMode: PdaSubItemCalcMode;
  customFormula?: string;
} {
  const u = normMatchText(`${t.unitBase} ${t.formulaExpr} ${t.conceptEs}`);
  if (u.includes('loa') && (u.includes('hr') || u.includes('estadia'))) {
    return { calcMode: 'loa_hrs' };
  }
  if (u.includes('remolcador')) {
    return { calcMode: 'tug_hrs' };
  }
  if (u.includes('trb') || u.includes('grt') || u.includes('uab')) {
    return { calcMode: 'grt_rate' };
  }
  if (u.includes('tonelada')) {
    return { calcMode: 'custom_formula', customFormula: 'QTY * TARIFA * CANT' };
  }
  if (u.includes('dia adicional') || u.includes('extra day')) {
    return { calcMode: 'agency_extra_days' };
  }
  if (u.includes('tecnico') || u.includes('technician')) {
    return { calcMode: 'technicians' };
  }
  if (u.includes('inspector') || u.includes('sire') || u.includes('surveyor')) {
    return { calcMode: 'inspectors' };
  }
  if (u.includes('embarque')) {
    return { calcMode: 'crew_on' };
  }
  if (u.includes('desembarque') || u.includes('repatriac')) {
    return { calcMode: 'crew_off' };
  }
  if (u.includes('tripulante')) {
    return { calcMode: 'crew_total' };
  }
  return { calcMode: 'per_qty' };
}

export function createPdaSubItemFromTariff(t: TariffRecord, defaultQty = 1): PdaSubItem {
  const inferred = inferPdaCalcModeFromTariff(t);
  return {
    id: `sub_tar_${t.id}`,
    label: t.optic || t.conceptEs || t.chapter,
    labelEn: t.conceptEn || t.optic || t.conceptEs || t.chapter,
    unitLabel: t.unitBase || 'Por servicio',
    calcMode: inferred.calcMode,
    customFormula: inferred.customFormula,
    rate: t.rateAmount ?? 0,
    qty: defaultQty,
    linkedTariffId: t.id,
    linkedSource: formatTariffSource(t),
  };
}

export function createPdaConceptFromTariff(t: TariffRecord, rubroId: string): PdaConcept {
  const inferred = inferPdaCalcModeFromTariff(t);
  const title = t.optic && t.optic !== t.chapter ? `${t.chapter} — ${t.optic}` : t.conceptEs || t.chapter;
  return {
    id: `pda_tar_${t.id}_${Date.now().toString(36)}`,
    rubroId,
    code: t.code || 'TAR-LINK',
    provider: t.operatorRef || t.clsClientName || t.portName || 'Tarifario Oficial',
    title,
    pdfTitle: t.optic || t.conceptEn || t.conceptEs || t.chapter,
    currency: t.currency,
    vatPct: 0,
    active: true,
    mode: 'breakdown',
    linkedTariffId: t.id,
    linkedSource: formatTariffSource(t),
    subItems: [
      {
        id: `sub_tar_${t.id}`,
        label: t.optic || t.conceptEs || t.chapter,
        labelEn: t.conceptEn || t.optic || t.conceptEs || t.chapter,
        unitLabel: t.unitBase || 'Por servicio',
        calcMode: inferred.calcMode,
        customFormula: inferred.customFormula,
        rate: t.rateAmount ?? 0,
        qty: 1,
        linkedTariffId: t.id,
        linkedSource: formatTariffSource(t),
      },
    ],
  };
}

/**
 * Resolves the live Harbor Master (Capitanía de Puerto) Ordinary and Extra-Ordinary tariffs
 * for the active port and GRT bracket (preferring port-specific overrides, falling back to federal).
 */
export function resolveHarborMasterScheduleTariffs(
  allTariffs: TariffRecord[],
  form: Pick<PdaFormData, 'portId' | 'grt' | 'vesselType'>
): {
  ordinary: TariffRecord | null;
  extraordinary: TariffRecord | null;
  ordinarySource: string | null;
  extraordinarySource: string | null;
} {
  const portTariffs = allTariffs.filter(
    (t) => !t.tariffCategory || t.tariffCategory === 'port'
  );
  const portSpecific = portTariffs.filter((t) => t.portId === form.portId);
  const federal = portTariffs.filter((t) => t.portId === 'general');

  const isOrd = (t: TariffRecord) => {
    const c = normMatchText(t.chapter);
    return c.includes('ordinario') && !c.includes('extra');
  };
  const isExtra = (t: TariffRecord) => {
    const c = normMatchText(t.chapter);
    return c.includes('extra ordinario') || c.includes('extraordinario');
  };

  const hmOrdPool = [...portSpecific.filter(isOrd), ...federal.filter(isOrd)];
  const hmExtraPool = [...portSpecific.filter(isExtra), ...federal.filter(isExtra)];

  const ordinary = pickBestPortTariff(hmOrdPool, form.grt, form.vesselType) ?? null;
  const extraordinary = pickBestPortTariff(hmExtraPool, form.grt, form.vesselType) ?? null;

  return {
    ordinary,
    extraordinary,
    ordinarySource: ordinary ? formatTariffSource(ordinary) : null,
    extraordinarySource: extraordinary ? formatTariffSource(extraordinary) : null,
  };
}

/**
 * Syncs live official port, federal, agency, husbandry, crew change, and CLS tariffs from the
 * Tarifario database into every PDA concept whenever Port, Terminal, GRT, Vessel Type, CLS client,
 * or Tarifario records change.
 */
export function applyLiveTariffsToConcepts(
  concepts: PdaConcept[],
  allTariffs: TariffRecord[],
  form: PdaFormData,
  ports: PortRecord[],
  terminals: TerminalRecord[]
): PdaConcept[] {
  const port = ports.find((p) => p.id === form.portId);
  const terminal = terminals.find((t) => t.id === form.terminalId);
  const portCodePrefix = (port?.code || 'COA').toUpperCase().slice(0, 3);
  const portDisplayName = port?.name || 'Puerto';

  const tariffById = new Map<string, TariffRecord>();
  for (const t of allTariffs) {
    tariffById.set(t.id, t);
  }

  // ==================== 1. PORT & FEDERAL TARIFFS ====================
  const portTariffs = allTariffs.filter(
    (t) =>
      t.tariffCategory === 'port' &&
      t.rateAmount !== null &&
      (t.portId === form.portId || t.portId === 'general')
  );
  const portSpecific = portTariffs.filter((t) => t.portId === form.portId);
  const federal = portTariffs.filter((t) => t.portId === 'general');

  const filterByTerminal = (list: TariffRecord[]) => {
    if (form.terminalId && form.terminalId !== 'all') {
      const exact = list.filter((t) => t.terminalId === form.terminalId);
      if (exact.length > 0) return exact;
    }
    const gen = list.filter((t) => t.terminalId === null);
    return gen.length > 0 ? gen : list;
  };

  const { ordinary: hmOrdTariff, extraordinary: hmExtraTariff } =
    resolveHarborMasterScheduleTariffs(allTariffs, form);

  // Port Dues (Fixed, Variable by vesselType, Daily)
  const pfTariff = pickBestPortTariff(
    filterByTerminal(portSpecific.filter((t) => normMatchText(t.chapter).includes('puerto fijo'))),
    form.grt,
    form.vesselType
  );
  const pvTariff = pickBestPortTariff(
    filterByTerminal(
      portSpecific.filter((t) => normMatchText(t.chapter).includes('puerto variable'))
    ),
    form.grt,
    form.vesselType
  );
  const pdTariff = pickBestPortTariff(
    filterByTerminal(portSpecific.filter((t) => normMatchText(t.chapter).includes('puerto diario'))),
    form.grt,
    form.vesselType
  );

  // Dockage (Atraque) + Wharfage (Muellaje)
  const dockAll = filterByTerminal(
    portSpecific.filter((t) => normMatchText(t.chapter).includes('atraque'))
  );
  const dockNonSecond = dockAll.filter(
    (t) =>
      !normMatchText(`${t.unitBase} ${t.conceptEs} ${t.conditionNote}`).includes('2a posicion') &&
      !normMatchText(`${t.unitBase} ${t.conceptEs} ${t.conditionNote}`).includes('2da posicion')
  );
  const dockPrimaryPool =
    form.terminalId === 'all'
      ? dockNonSecond.filter((t) => normMatchText(t.terminalName || '').includes('asipona'))
      : dockNonSecond;
  const dockTariff = pickBestPortTariff(
    dockPrimaryPool.length > 0 ? dockPrimaryPool : dockNonSecond.length > 0 ? dockNonSecond : dockAll,
    form.grt,
    form.vesselType
  );
  const dockSecondTariff = dockAll.find((t) => {
    const txt = normMatchText(`${t.unitBase} ${t.conceptEs} ${t.conditionNote}`);
    return txt.includes('2a posicion') || txt.includes('2da posicion');
  });

  // Wharfage (Muellaje) — only apply when matched to selected terminal or general port
  const wharfageScope =
    form.terminalId && form.terminalId !== 'all'
      ? portSpecific.filter((t) => t.terminalId === form.terminalId || t.terminalId === null)
      : portSpecific.filter((t) => t.terminalId === null);
  const wharfageCargoTariff = wharfageScope.find((t) => normMatchText(t.chapter) === 'muellaje');
  const wharfageOnTariff = wharfageScope.find((t) => {
    const c = normMatchText(t.chapter);
    return c.includes('muellaje') && c.includes('embarque') && !c.includes('desembarque');
  });
  const wharfageOffTariff = wharfageScope.find((t) => {
    const c = normMatchText(t.chapter);
    return c.includes('muellaje') && c.includes('desembarque');
  });

  // Pilotage (by TRB + Vessel Type)
  const pilotTariff = pickBestPortTariff(
    portSpecific.filter((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('pilotaje') || c.includes('uab');
    }),
    form.grt,
    form.vesselType
  );

  // Launch (Lanchaje)
  const launchAll = portSpecific.filter((t) => normMatchText(t.chapter).includes('lanchaje'));
  const launchGeneralTariff =
    launchAll.find((t) =>
      /\b(general|paquete|piloto|autoridades|completo)\b/.test(
        normMatchText(`${t.conceptEs} ${t.unitBase} ${t.description}`)
      )
    ) || launchAll[0];
  const launchInTariff = launchAll.find((t) =>
    /\b(entrada|arribo|in)\b/.test(normMatchText(`${t.conceptEs} ${t.unitBase}`))
  );
  const launchOutTariff = launchAll.find((t) =>
    /\b(salida|zarpe|out)\b/.test(normMatchText(`${t.conceptEs} ${t.unitBase}`))
  );
  const launchExtraTariff = launchAll.find((t) =>
    /\b(adicional|espera|extra)\b/.test(normMatchText(`${t.conceptEs} ${t.unitBase}`))
  );

  // Towage (Remolcadores by TRB)
  const tugTariff = pickBestPortTariff(
    portSpecific.filter((t) => normMatchText(t.chapter).includes('remolcadores')),
    form.grt,
    form.vesselType
  );

  // Lines / Mooring (Amarradores by TRB)
  const linesAll = portSpecific.filter((t) => normMatchText(t.chapter).includes('amarradores'));
  const linesPerRopeTariff = linesAll.find((t) =>
    normMatchText(`${t.unitBase} ${t.conceptEs}`).includes('cabo')
  );
  const linesManeuverPool = linesAll.filter(
    (t) => !normMatchText(`${t.unitBase} ${t.conceptEs}`).includes('cabo')
  );
  const linesTariff = pickBestPortTariff(
    linesManeuverPool.length > 0 ? linesManeuverPool : linesAll,
    form.grt,
    form.vesselType
  );

  // Immigration (INAMI) — portSpecific first, then federal
  const inmPool = [
    ...portSpecific.filter((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('inami') || c.includes('migrac');
    }),
    ...federal.filter((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('inami') || c.includes('migrac');
    }),
  ];
  const inmArrivalTariff =
    inmPool.find(
      (t) =>
        normMatchText(t.conceptEs).includes('muelle') &&
        normMatchText(t.unitBase).includes('arribo')
    ) || inmPool.find((t) => normMatchText(t.conceptEs).includes('muelle'));
  const inmDepartureTariff =
    inmPool.find(
      (t) =>
        normMatchText(t.conceptEs).includes('muelle') &&
        (normMatchText(t.unitBase).includes('zarpe') ||
          normMatchText(t.unitBase).includes('despacho'))
    ) || inmArrivalTariff;
  const inmFondeoTariff = inmPool.find((t) => normMatchText(t.conceptEs).includes('fonde'));
  const inmDnrTariff = inmPool.find((t) => normMatchText(t.conceptEs).includes('dnr'));
  const inmTechVisitTariff = inmPool.find((t) =>
    normMatchText(`${t.conceptEs} ${t.unitBase}`).includes('visita tecnica')
  );

  // Sanitation (Sanidad Internacional) & SENASICA — portSpecific FIRST, then federal!
  const sanidadTariff =
    portSpecific.find((t) => normMatchText(t.chapter).includes('sanidad')) ||
    federal.find((t) => normMatchText(t.chapter).includes('sanidad'));
  const senasicaTariff =
    portSpecific.find((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('senasica') || c.includes('quarentine') || c.includes('cuarenten');
    }) ||
    federal.find((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('senasica') || c.includes('quarentine') || c.includes('cuarenten');
    });

  // Customs (ANAM) — portSpecific first, then federal
  const anamPool = [
    ...portSpecific.filter((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('anam') || c.includes('aduana');
    }),
    ...federal.filter((t) => {
      const c = normMatchText(t.chapter);
      return c.includes('anam') || c.includes('aduana');
    }),
  ];
  const anamArrivalTariff =
    anamPool.find((t) => normMatchText(t.unitBase).includes('arribo')) || anamPool[0];
  const anamSailingTariff =
    anamPool.find(
      (t) =>
        normMatchText(t.unitBase).includes('zarpe') || normMatchText(t.unitBase).includes('salida')
    ) || anamArrivalTariff;

  // ==================== 2. AGENCY, HUSBANDRY, CREW & CLS TARIFFS ====================
  const pricedServiceTariffs = allTariffs.filter(
    (t) => t.tariffCategory === 'cls' && t.rateAmount !== null && t.rateAmount > 0
  );

  const isCustomCls = Boolean(form.clsClientId && form.clsClientId !== 'cls-direct');
  const clsClientTariffs = isCustomCls
    ? pricedServiceTariffs.filter((t) => t.clsClientId === form.clsClientId)
    : [];
  const appliedClsTariffIds = new Set<string>();
  const directTariffs = pricedServiceTariffs.filter((t) => t.clsClientId === 'cls-direct');
  const directAgencyTariffs = directTariffs.filter((t) => classifyServiceKind(t) === 'agency');
  const directCrewTariffs = directTariffs.filter((t) => classifyServiceKind(t) === 'crew_change');
  const directHusbandryTariffs = directTariffs.filter(
    (t) => classifyServiceKind(t) === 'husbandry'
  );

  // Factory defaults lookup so switching from CLS A -> Direct / CLS B never leaves stale CLS prices behind
  const factoryDefaults = createDefaultPdaConcepts();
  const factoryConceptById = new Map<string, PdaConcept>();
  for (const fc of factoryDefaults) {
    factoryConceptById.set(fc.id, fc);
  }

  const preferPortScoped = (list: TariffRecord[]): TariffRecord | undefined => {
    if (list.length === 0) return undefined;
    const exactPort = list.find((t) => t.portId === form.portId);
    if (exactPort) return exactPort;
    const globalRow = list.find((t) => !t.portId || t.portId === 'general');
    return globalRow || list[0];
  };

  /**
   * Resolves a canonical Agenciamiento / Husbandry Fee / Crew Change Fee concept ID
   * (e.g. 'ag-agency-fee', 'ag-extra-days', 'ag-extra-berth', 'ag-other-agency-fee', etc.).
   * Strictly matches the canonical concept so "Agency Fee - Extra Berth" NEVER overwrites "Agency Fee"!
   */
  const resolveCanonicalFee = (directoryItemId: string): TariffRecord | undefined => {
    if (isCustomCls) {
      const clsMatches = clsClientTariffs.filter(
        (t) => matchServiceDirectoryItem(t)?.id === directoryItemId
      );
      const picked = preferPortScoped(clsMatches);
      if (picked) {
        for (const m of clsMatches) appliedClsTariffIds.add(m.id);
        return picked;
      }
    }
    const directMatches = directAgencyTariffs.filter(
      (t) => matchServiceDirectoryItem(t)?.id === directoryItemId
    );
    return preferPortScoped(directMatches);
  };

  /**
   * Resolves standalone operational tariffs (Crew Change Services / Husbandry Services)
   * with CLS override priority, port-scope priority, and optional multi-tier (min/max) support.
   */
  const resolveOperationalPool = (
    directPool: TariffRecord[],
    predicate: (t: TariffRecord) => boolean
  ): TariffRecord[] => {
    if (isCustomCls) {
      const clsHits = clsClientTariffs.filter(predicate);
      if (clsHits.length > 0) {
        for (const h of clsHits) appliedClsTariffIds.add(h.id);
        const portHits = clsHits.filter((t) => t.portId === form.portId);
        return portHits.length > 0 ? portHits : clsHits;
      }
    }
    const directHits = directPool.filter(predicate);
    if (directHits.length === 0) return [];
    const portHits = directHits.filter((t) => t.portId === form.portId);
    return portHits.length > 0 ? portHits : directHits;
  };

  const pickMinRate = (list: TariffRecord[]): TariffRecord | undefined => {
    if (list.length === 0) return undefined;
    return [...list].sort((a, b) => (a.rateAmount ?? 0) - (b.rateAmount ?? 0))[0];
  };

  const pickMaxRate = (list: TariffRecord[]): TariffRecord | undefined => {
    if (list.length === 0) return undefined;
    return [...list].sort((a, b) => (b.rateAmount ?? 0) - (a.rateAmount ?? 0))[0];
  };

  // Canonical Agency Fee concepts
  const agencyBaseTariff = resolveCanonicalFee('ag-agency-fee');
  const agencyExtraDaysTariff = resolveCanonicalFee('ag-extra-days');
  const agencyExtraBerthTariff = resolveCanonicalFee('ag-extra-berth');
  const agencyOtherFeeTariff = resolveCanonicalFee('ag-other-agency-fee');

  const resolvedBaseAgencyRate = agencyBaseTariff?.rateAmount ?? 3500;

  // Remaining 6 Agency Fee concepts (auto-attached if user has entered rates in Tarifario)
  const extraAgencyFeeItems = AGENCY_FEE_CHAPTERS.agency_fee.items
    .filter(
      (item) =>
        item.id !== 'ag-agency-fee' &&
        item.id !== 'ag-extra-days' &&
        item.id !== 'ag-extra-berth' &&
        item.id !== 'ag-other-agency-fee'
    )
    .map((item) => ({ item, tariff: resolveCanonicalFee(item.id) }))
    .filter((x): x is { item: (typeof AGENCY_FEE_CHAPTERS.agency_fee.items)[number]; tariff: TariffRecord } => Boolean(x.tariff));

  // Crew Change Services & Crew Change Fee tariffs
  const crewImmPool = resolveOperationalPool(directCrewTariffs, (t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs} ${t.chapter}`);
    return h.includes('inmmigration') || h.includes('immigration') || h.includes('migracion');
  });
  const crewOktbPool = resolveOperationalPool(directCrewTariffs, (t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs} ${t.chapter}`);
    return h.includes('oktb') || h.includes('ok to board') || h.includes('visa');
  });
  const crewTransportPool = resolveOperationalPool(directCrewTariffs, (t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs} ${t.chapter}`);
    return h.includes('transport') || h.includes('shuttle') || h.includes('traslado');
  });
  const crewLaunchPool = resolveOperationalPool(directCrewTariffs, (t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs}`);
    return h.includes('launch') || h.includes('lancha');
  });
  const crewHotelPool = resolveOperationalPool(directCrewTariffs, (t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs}`);
    return h.includes('hotel') || h.includes('accommodat');
  });
  const crewShorePassTariff = pickMinRate(
    resolveOperationalPool(directCrewTariffs, (t) =>
      normMatchText(`${t.optic} ${t.conceptEs}`).includes('shore pass')
    )
  );
  const crewMealsTariff = pickMinRate(
    resolveOperationalPool(directCrewTariffs, (t) =>
      normMatchText(`${t.optic} ${t.conceptEs}`).includes('meal')
    )
  );
  const crewOtherCostTariff = pickMinRate(
    resolveOperationalPool(directCrewTariffs, (t) =>
      normMatchText(`${t.optic} ${t.conceptEs}`).includes('other crew')
    )
  );
  const crewAirTicketTariff = pickMinRate(
    resolveOperationalPool(directCrewTariffs, (t) =>
      normMatchText(`${t.optic} ${t.conceptEs}`).includes('air ticket')
    )
  );
  const crewLostLuggageTariff = pickMinRate(
    resolveOperationalPool(directCrewTariffs, (t) =>
      normMatchText(`${t.optic} ${t.conceptEs}`).includes('luggage')
    )
  );

  // Husbandry Fee (Agenciamiento / CLS) + standalone Husbandry Services tariffs
  const husbAgencyFeeTariff = resolveCanonicalFee('hu-husbandry-agency-fee');
  const husbTechniciansTariff = resolveCanonicalFee('hu-handling-technicians');
  const husbInspectorsTariff =
    resolveCanonicalFee('hu-vetting-class') ||
    pickMinRate(
      resolveOperationalPool(directHusbandryTariffs, (t) => {
        const h = normMatchText(`${t.optic} ${t.conceptEs}`);
        return h.includes('inspection') || h.includes('survey');
      })
    );
  const husbVisitsTariff =
    resolveCanonicalFee('hu-documentation-delivery') ||
    pickMinRate(
      resolveOperationalPool(directHusbandryTariffs, (t) =>
        normMatchText(`${t.optic} ${t.conceptEs}`).includes('courier')
      )
    );
  const husbTransportPool = resolveOperationalPool(directHusbandryTariffs, (t) =>
    normMatchText(`${t.optic} ${t.conceptEs}`).includes('transport')
  );
  const husbHotelPool = resolveOperationalPool(directHusbandryTariffs, (t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs}`);
    return h.includes('hotel') || h.includes('accommodat');
  });

  // Remaining priced Husbandry Fee items from Agenciamiento / CLS
  const extraHusbandryFeeItems = AGENCY_FEE_CHAPTERS.husbandry_fee.items
    .filter(
      (item) =>
        item.id !== 'hu-husbandry-agency-fee' &&
        item.id !== 'hu-handling-technicians' &&
        item.id !== 'hu-vetting-class' &&
        item.id !== 'hu-documentation-delivery'
    )
    .map((item) => ({ item, tariff: resolveCanonicalFee(item.id) }))
    .filter(
      (
        x
      ): x is {
        item: (typeof AGENCY_FEE_CHAPTERS.husbandry_fee.items)[number];
        tariff: TariffRecord;
      } => Boolean(x.tariff)
    );

  // Additional priced standalone Husbandry Services tariffs (Spare Parts, Fresh Water, etc.)
  const extraStandaloneHusbandryTariffs = directHusbandryTariffs.filter((t) => {
    const h = normMatchText(`${t.optic} ${t.conceptEs}`);
    return (
      !h.includes('transport') &&
      !h.includes('courier') &&
      !h.includes('hotel') &&
      !h.includes('accommodat') &&
      !h.includes('inspection') &&
      !h.includes('survey')
    );
  });

  // Capture prior pda-cls-extra quantities if staying on the same CLS client
  const prevClsExtraConcept = concepts.find((c) => c.id === 'pda-cls-extra');
  const prevClsExtraSubById = new Map<string, PdaSubItem>();
  if (prevClsExtraConcept) {
    for (const s of prevClsExtraConcept.subItems) {
      prevClsExtraSubById.set(s.id, s);
    }
  }

  // ==================== 3. APPLY LIVE RATES TO ALL PDA CONCEPTS ====================
  const syncedConcepts = concepts
    .filter((concept) => concept.id !== 'pda-cls-extra')
    .map((concept) => {
      const factoryConcept = factoryConceptById.get(concept.id);
      const updated: PdaConcept = {
        ...concept,
        subItems: concept.subItems.map((s) => {
          // Reset stale CLS-sourced rates back to factory defaults before re-applying current CLS/Direct
          if (s.linkedSource?.startsWith('CLS ')) {
            const factorySub = factoryConcept?.subItems.find((fs) => fs.id === s.id);
            if (factorySub) {
              return {
                ...s,
                rate: factorySub.rate,
                linkedTariffId: undefined,
                linkedSource: undefined,
              };
            }
          }
          return { ...s };
        }),
      };

      // Reset stale CLS-sourced flat concept back to factory default before re-applying current CLS/Direct
      if (updated.linkedSource?.startsWith('CLS ') && factoryConcept) {
        updated.flatRate = factoryConcept.flatRate;
        updated.currency = factoryConcept.currency;
        updated.linkedTariffId = undefined;
        updated.linkedSource = undefined;
      }

    // 3A. Generic direct-linked concepts / sub-items imported via "+ Desde Tarifario"
    if (updated.linkedTariffId && !updated.id.startsWith('pda-')) {
      const directRow = tariffById.get(updated.linkedTariffId);
      if (directRow && directRow.rateAmount !== null && directRow.rateAmount >= 0) {
        updated.currency = directRow.currency;
        updated.linkedSource = formatTariffSource(directRow);
        if (updated.mode === 'flat') {
          updated.flatRate = directRow.rateAmount;
        }
      }
    }
    updated.subItems = updated.subItems.map((s) => {
      if (s.linkedTariffId && s.id.startsWith('sub_tar_')) {
        const directRow = tariffById.get(s.linkedTariffId);
        if (directRow && directRow.rateAmount !== null && directRow.rateAmount >= 0) {
          return {
            ...s,
            rate: directRow.rateAmount,
            linkedSource: formatTariffSource(directRow),
          };
        }
      }
      return s;
    });

    // 3B. Port Charges Concepts
    if (concept.id === 'pda-harbor-master') {
      updated.code = `${portCodePrefix}-HM-01`;
      updated.provider = `Capitanía de Puerto ${portDisplayName}`;
      const defaultHmTariff = hmOrdTariff || hmExtraTariff;
      if (defaultHmTariff) {
        updated.currency = defaultHmTariff.currency;
        updated.linkedTariffId = defaultHmTariff.id;
        updated.linkedSource = formatTariffSource(defaultHmTariff);
      }
      // Remove legacy empty hm-overtime row so Arribo, Fondeo & Despacho each control Ord/Extraord inline
      updated.subItems = updated.subItems
        .filter((s) => !(s.id === 'hm-overtime' && (Number(s.qty) || 0) === 0))
        .map((s) => {
          if (s.id === 'hm-arrival' || s.id === 'hm-anchorage' || s.id === 'hm-clearance') {
            const sched = s.scheduleType === 'extraordinario' ? 'extraordinario' : 'ordinario';
            const matched =
              sched === 'extraordinario'
                ? hmExtraTariff || hmOrdTariff
                : hmOrdTariff || hmExtraTariff;
            if (matched && matched.rateAmount !== null && matched.rateAmount > 0) {
              return {
                ...s,
                scheduleType: sched,
                rate: matched.rateAmount,
                linkedTariffId: matched.id,
                linkedSource: formatTariffSource(matched),
              };
            }
            return { ...s, scheduleType: sched };
          }
          return s;
        });
    } else if (concept.id === 'pda-port-dues') {
      updated.code = `${portCodePrefix}-PORT-01`;
      updated.provider = `ASIPONA ${portDisplayName}`;
      if (pfTariff?.currency) updated.currency = pfTariff.currency;
      else if (pvTariff?.currency) updated.currency = pvTariff.currency;
      updated.subItems = updated.subItems.map((s) => {
        if (s.calcMode === 'fixed' && pfTariff && pfTariff.rateAmount && pfTariff.rateAmount > 0) {
          return {
            ...s,
            rate: pfTariff.rateAmount,
            linkedTariffId: pfTariff.id,
            linkedSource: formatTariffSource(pfTariff),
          };
        }
        if (
          s.calcMode === 'grt_rate' &&
          pvTariff &&
          pvTariff.rateAmount &&
          pvTariff.rateAmount > 0
        ) {
          return {
            ...s,
            rate: pvTariff.rateAmount,
            linkedTariffId: pvTariff.id,
            linkedSource: formatTariffSource(pvTariff),
          };
        }
        return s;
      });
      if (pdTariff && pdTariff.rateAmount && pdTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'port-daily',
          () => ({
            id: 'port-daily',
            label: `Puerto Diario (${pdTariff.conceptEs})`,
            labelEn: 'Daily Port Charge',
            unitLabel: pdTariff.unitBase || 'Por día',
            calcMode: 'per_qty',
            rate: pdTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: pdTariff.rateAmount!,
            linkedTariffId: pdTariff.id,
            linkedSource: formatTariffSource(pdTariff),
          }
        );
      }
      if (pfTariff || pvTariff) {
        updated.linkedSource = formatTariffSource(pfTariff || pvTariff!);
      }
    } else if (concept.id === 'pda-dockage') {
      updated.code = `${portCodePrefix}-DOCK-COM`;
      updated.provider = terminal ? terminal.name : `ASIPONA ${portDisplayName}`;
      updated.title = `Atraque / Muellaje (${terminal ? terminal.name : `ASIPONA ${portDisplayName}`})`;
      if (dockTariff && dockTariff.rateAmount && dockTariff.rateAmount > 0) {
        updated.currency = dockTariff.currency;
        updated.linkedTariffId = dockTariff.id;
        updated.linkedSource = formatTariffSource(dockTariff);
        updated.subItems = updated.subItems.map((s) =>
          s.id === 'dock-stay' || (s.calcMode === 'loa_hrs' && s.id !== 'dock-stay-2nd')
            ? {
                ...s,
                rate: dockTariff.rateAmount!,
                linkedTariffId: dockTariff.id,
                linkedSource: formatTariffSource(dockTariff),
              }
            : s
        );
      }
      if (dockSecondTariff && dockSecondTariff.rateAmount && dockSecondTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'dock-stay-2nd',
          () => ({
            id: 'dock-stay-2nd',
            label: 'Atraque 2a Posición',
            labelEn: 'Berthage 2nd Position',
            unitLabel: dockSecondTariff.unitBase || 'LOA × hrs',
            calcMode: 'loa_hrs',
            rate: dockSecondTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: dockSecondTariff.rateAmount!,
            linkedTariffId: dockSecondTariff.id,
            linkedSource: formatTariffSource(dockSecondTariff),
          }
        );
      }
      if (wharfageCargoTariff && wharfageCargoTariff.rateAmount && wharfageCargoTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'dock-wharfage-cargo',
          () => ({
            id: 'dock-wharfage-cargo',
            label: 'Muellaje Carga (Por tonelada)',
            labelEn: 'Cargo Wharfage',
            unitLabel: wharfageCargoTariff.unitBase || 'Por tonelada',
            calcMode: 'custom_formula',
            customFormula: 'QTY * TARIFA * CANT',
            rate: wharfageCargoTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: wharfageCargoTariff.rateAmount!,
            linkedTariffId: wharfageCargoTariff.id,
            linkedSource: formatTariffSource(wharfageCargoTariff),
          }
        );
      }
      if (wharfageOnTariff && wharfageOnTariff.rateAmount && wharfageOnTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'dock-wharfage-on',
          () => ({
            id: 'dock-wharfage-on',
            label: 'Muellaje Embarque Personal',
            labelEn: 'Wharfage Crew Embarkation',
            unitLabel: wharfageOnTariff.unitBase || 'Por persona',
            calcMode: 'crew_on',
            rate: wharfageOnTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: wharfageOnTariff.rateAmount!,
            linkedTariffId: wharfageOnTariff.id,
            linkedSource: formatTariffSource(wharfageOnTariff),
          }
        );
      }
      if (wharfageOffTariff && wharfageOffTariff.rateAmount && wharfageOffTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'dock-wharfage-off',
          () => ({
            id: 'dock-wharfage-off',
            label: 'Muellaje Desembarque Personal',
            labelEn: 'Wharfage Crew Disembarkation',
            unitLabel: wharfageOffTariff.unitBase || 'Por persona',
            calcMode: 'crew_off',
            rate: wharfageOffTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: wharfageOffTariff.rateAmount!,
            linkedTariffId: wharfageOffTariff.id,
            linkedSource: formatTariffSource(wharfageOffTariff),
          }
        );
      }
    } else if (concept.id === 'pda-pilotage') {
      updated.code = `${portCodePrefix}-PILOT-01`;
      updated.provider = `Cuerpo de Pilotos de Puerto ${portDisplayName}`;
      if (pilotTariff && pilotTariff.rateAmount && pilotTariff.rateAmount > 0) {
        updated.currency = pilotTariff.currency;
        updated.linkedTariffId = pilotTariff.id;
        updated.linkedSource = formatTariffSource(pilotTariff);
        updated.subItems = updated.subItems.map((s) =>
          s.calcMode === 'grt_rate'
            ? {
                ...s,
                rate: pilotTariff.rateAmount!,
                linkedTariffId: pilotTariff.id,
                linkedSource: formatTariffSource(pilotTariff),
              }
            : s
        );
      }
    } else if (concept.id === 'pda-launch') {
      updated.code = `${portCodePrefix}-LAUNCH-01`;
      if (updated.pdfTitle === 'Launch service') {
        updated.pdfTitle = 'Launch Services';
      }
      if (launchGeneralTariff && launchGeneralTariff.rateAmount && launchGeneralTariff.rateAmount > 0) {
        const genRate = launchGeneralTariff.rateAmount;
        const singleTripFallback = genRate >= 15000 ? round2(genRate / 2) : genRate;
        updated.currency = launchGeneralTariff.currency;
        updated.linkedTariffId = launchGeneralTariff.id;
        updated.linkedSource = formatTariffSource(launchGeneralTariff);
        updated.subItems = updated.subItems.map((s) => {
          if (s.id === 'launch-general') {
            return {
              ...s,
              rate: genRate,
              linkedTariffId: launchGeneralTariff.id,
              linkedSource: formatTariffSource(launchGeneralTariff),
            };
          }
          if (s.id === 'launch-in') {
            const t = launchInTariff || launchGeneralTariff;
            return {
              ...s,
              rate: launchInTariff?.rateAmount ?? singleTripFallback,
              linkedTariffId: t.id,
              linkedSource: formatTariffSource(t),
            };
          }
          if (s.id === 'launch-out') {
            const t = launchOutTariff || launchGeneralTariff;
            return {
              ...s,
              rate: launchOutTariff?.rateAmount ?? singleTripFallback,
              linkedTariffId: t.id,
              linkedSource: formatTariffSource(t),
            };
          }
          if (s.id === 'launch-extra' && launchExtraTariff?.rateAmount) {
            return {
              ...s,
              rate: launchExtraTariff.rateAmount,
              linkedTariffId: launchExtraTariff.id,
              linkedSource: formatTariffSource(launchExtraTariff),
            };
          }
          return s;
        });
      }
    } else if (concept.id === 'pda-towage') {
      updated.code = `${portCodePrefix}-TUG-01`;
      if (tugTariff && tugTariff.rateAmount && tugTariff.rateAmount > 0) {
        updated.currency = tugTariff.currency;
        updated.linkedTariffId = tugTariff.id;
        updated.linkedSource = formatTariffSource(tugTariff);
        updated.subItems = updated.subItems.map((s) =>
          s.calcMode === 'tug_hrs'
            ? {
                ...s,
                rate: tugTariff.rateAmount!,
                linkedTariffId: tugTariff.id,
                linkedSource: formatTariffSource(tugTariff),
              }
            : s
        );
      }
    } else if (concept.id === 'pda-lines') {
      updated.code = `${portCodePrefix}-LINES-01`;
      updated.provider = `Amarradores del Puerto ${portDisplayName}`;
      if (linesTariff && linesTariff.rateAmount && linesTariff.rateAmount > 0) {
        updated.currency = linesTariff.currency;
        updated.linkedTariffId = linesTariff.id;
        updated.linkedSource = formatTariffSource(linesTariff);
        updated.subItems = updated.subItems.map((s) => {
          if (s.id === 'lines-in' || s.id === 'lines-out') {
            return {
              ...s,
              rate: linesTariff.rateAmount!,
              linkedTariffId: linesTariff.id,
              linkedSource: formatTariffSource(linesTariff),
            };
          }
          if (s.id === 'lines-per-rope' && linesPerRopeTariff?.rateAmount) {
            return {
              ...s,
              rate: linesPerRopeTariff.rateAmount,
              linkedTariffId: linesPerRopeTariff.id,
              linkedSource: formatTariffSource(linesPerRopeTariff),
            };
          }
          return s;
        });
      }
    } else if (concept.id === 'pda-immigration') {
      updated.code = `${portCodePrefix}-INM-01`;
      if (inmArrivalTariff) {
        updated.currency = inmArrivalTariff.currency;
        updated.linkedTariffId = inmArrivalTariff.id;
        updated.linkedSource = formatTariffSource(inmArrivalTariff);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'inm-arrival' && inmArrivalTariff?.rateAmount) {
          return {
            ...s,
            rate: inmArrivalTariff.rateAmount,
            linkedTariffId: inmArrivalTariff.id,
            linkedSource: formatTariffSource(inmArrivalTariff),
          };
        }
        if (s.id === 'inm-departure' && inmDepartureTariff?.rateAmount) {
          return {
            ...s,
            rate: inmDepartureTariff.rateAmount,
            linkedTariffId: inmDepartureTariff.id,
            linkedSource: formatTariffSource(inmDepartureTariff),
          };
        }
        if (s.id === 'inm-anchorage' && inmFondeoTariff?.rateAmount) {
          return {
            ...s,
            rate: inmFondeoTariff.rateAmount,
            linkedTariffId: inmFondeoTariff.id,
            linkedSource: formatTariffSource(inmFondeoTariff),
          };
        }
        if (s.id === 'inm-dnr' && inmDnrTariff?.rateAmount) {
          return {
            ...s,
            rate: inmDnrTariff.rateAmount,
            linkedTariffId: inmDnrTariff.id,
            linkedSource: formatTariffSource(inmDnrTariff),
          };
        }
        return s;
      });
      if (inmTechVisitTariff && inmTechVisitTariff.rateAmount && inmTechVisitTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'inm-tech-visit',
          () => ({
            id: 'inm-tech-visit',
            label: 'Visita Técnica (INAMI)',
            labelEn: 'Technical Visit (INAMI)',
            unitLabel: inmTechVisitTariff.unitBase || 'Por visita',
            calcMode: 'per_qty',
            rate: inmTechVisitTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: inmTechVisitTariff.rateAmount!,
            linkedTariffId: inmTechVisitTariff.id,
            linkedSource: formatTariffSource(inmTechVisitTariff),
          }
        );
      }
    } else if (concept.id === 'pda-sanitation') {
      updated.code = `${portCodePrefix}-FUM-01`;
      if (updated.pdfTitle === 'Health Dept / Fumigation Certificate') {
        updated.pdfTitle = 'Health Dept / Fumigation Charge';
      }
      if (sanidadTariff && sanidadTariff.rateAmount && sanidadTariff.rateAmount > 0) {
        updated.currency = sanidadTariff.currency;
        updated.linkedTariffId = sanidadTariff.id;
        updated.linkedSource = formatTariffSource(sanidadTariff);
        if (updated.subItems[0]) {
          updated.subItems[0] = {
            ...updated.subItems[0],
            rate: sanidadTariff.rateAmount,
            linkedTariffId: sanidadTariff.id,
            linkedSource: formatTariffSource(sanidadTariff),
          };
        }
      }
      if (senasicaTariff && senasicaTariff.rateAmount && senasicaTariff.rateAmount > 0) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'san-senasica',
          () => ({
            id: 'san-senasica',
            label: `SENASICA (${senasicaTariff.conceptEs})`,
            labelEn: 'SENASICA Quarantine Inspection',
            unitLabel: senasicaTariff.unitBase || 'Por entrada',
            calcMode: 'per_qty',
            rate: senasicaTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: senasicaTariff.rateAmount!,
            linkedTariffId: senasicaTariff.id,
            linkedSource: formatTariffSource(senasicaTariff),
          }
        );
      }
    } else if (concept.id === 'pda-customs') {
      updated.code = `${portCodePrefix}-CUS-01`;
      if (anamArrivalTariff && anamArrivalTariff.rateAmount && anamArrivalTariff.rateAmount > 0) {
        updated.currency = anamArrivalTariff.currency;
        updated.linkedTariffId = anamArrivalTariff.id;
        updated.linkedSource = formatTariffSource(anamArrivalTariff);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'cus-arrival' && anamArrivalTariff?.rateAmount) {
          return {
            ...s,
            rate: anamArrivalTariff.rateAmount,
            linkedTariffId: anamArrivalTariff.id,
            linkedSource: formatTariffSource(anamArrivalTariff),
          };
        }
        if (s.id === 'cus-sailing' && anamSailingTariff?.rateAmount) {
          return {
            ...s,
            rate: anamSailingTariff.rateAmount,
            linkedTariffId: anamSailingTariff.id,
            linkedSource: formatTariffSource(anamSailingTariff),
          };
        }
        return s;
      });
    }

    // 3C. Crew Charges Concepts (Crew Change Protocol ON/OFF + OKTB + Shore Pass + Local/Out-of-Town Transport + Local/CDMX Hotel)
    else if (concept.id === 'pda-crew-main') {
      if (updated.pdfTitle === 'Crew Change (protocolo de embarque / desembarque)') {
        updated.pdfTitle = 'Protocol Embark / Disembark';
      }
      const immRateTariff = pickMinRate(crewImmPool);
      const oktbTariff = pickMinRate(crewOktbPool);
      if (immRateTariff) {
        updated.currency = immRateTariff.currency;
        updated.linkedSource = formatTariffSource(immRateTariff);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'crew-on-signer' && immRateTariff?.rateAmount) {
          return {
            ...s,
            rate: immRateTariff.rateAmount,
            linkedTariffId: immRateTariff.id,
            linkedSource: formatTariffSource(immRateTariff),
          };
        }
        if (s.id === 'crew-off-signer' && immRateTariff?.rateAmount) {
          return {
            ...s,
            rate: immRateTariff.rateAmount,
            linkedTariffId: immRateTariff.id,
            linkedSource: formatTariffSource(immRateTariff),
          };
        }
        if (s.id === 'crew-visa-inm' && oktbTariff?.rateAmount) {
          return {
            ...s,
            rate: oktbTariff.rateAmount,
            linkedTariffId: oktbTariff.id,
            linkedSource: formatTariffSource(oktbTariff),
          };
        }
        return s;
      });
    } else if (concept.id === 'pda-crew-oktb') {
      const oktbTariff = pickMinRate(crewOktbPool);
      if (oktbTariff?.rateAmount) {
        updated.currency = oktbTariff.currency;
        updated.linkedTariffId = oktbTariff.id;
        updated.linkedSource = formatTariffSource(oktbTariff);
        updated.subItems = updated.subItems.map((s) => ({
          ...s,
          rate: oktbTariff.rateAmount!,
          linkedTariffId: oktbTariff.id,
          linkedSource: formatTariffSource(oktbTariff),
        }));
      }
    } else if (concept.id === 'pda-crew-shore-pass') {
      if (crewShorePassTariff?.rateAmount) {
        updated.currency = crewShorePassTariff.currency;
        updated.linkedTariffId = crewShorePassTariff.id;
        updated.linkedSource = formatTariffSource(crewShorePassTariff);
        updated.subItems = updated.subItems.map((s) => ({
          ...s,
          rate: crewShorePassTariff.rateAmount!,
          linkedTariffId: crewShorePassTariff.id,
          linkedSource: formatTariffSource(crewShorePassTariff),
        }));
      }
    } else if (
      concept.id === 'pda-crew-tr-local-on' ||
      concept.id === 'pda-crew-tr-local-off'
    ) {
      const trLocal = pickMinRate(crewTransportPool);
      if (trLocal?.rateAmount) {
        updated.currency = trLocal.currency;
        updated.linkedTariffId = trLocal.id;
        updated.linkedSource = formatTariffSource(trLocal);
        updated.subItems = updated.subItems.map((s) => ({
          ...s,
          rate: trLocal.rateAmount!,
          linkedTariffId: trLocal.id,
          linkedSource: formatTariffSource(trLocal),
        }));
      }
    } else if (
      concept.id === 'pda-crew-tr-foraneo-on' ||
      concept.id === 'pda-crew-tr-foraneo-off'
    ) {
      const trAirport = pickMaxRate(crewTransportPool);
      if (trAirport?.rateAmount) {
        updated.currency = trAirport.currency;
        updated.linkedTariffId = trAirport.id;
        updated.linkedSource = formatTariffSource(trAirport);
        updated.subItems = updated.subItems.map((s) => ({
          ...s,
          rate: trAirport.rateAmount!,
          linkedTariffId: trAirport.id,
          linkedSource: formatTariffSource(trAirport),
        }));
      }
    } else if (concept.id === 'pda-crew-hotel-local') {
      const htLocal = pickMinRate(crewHotelPool);
      if (htLocal?.rateAmount) {
        updated.currency = htLocal.currency;
        updated.linkedTariffId = htLocal.id;
        updated.linkedSource = formatTariffSource(htLocal);
        updated.subItems = updated.subItems.map((s) => ({
          ...s,
          rate: htLocal.rateAmount!,
          linkedTariffId: htLocal.id,
          linkedSource: formatTariffSource(htLocal),
        }));
      }
    } else if (concept.id === 'pda-crew-hotel-cdmx') {
      const htOut = pickMaxRate(crewHotelPool);
      if (htOut?.rateAmount) {
        updated.currency = htOut.currency;
        updated.linkedTariffId = htOut.id;
        updated.linkedSource = formatTariffSource(htOut);
        updated.subItems = updated.subItems.map((s) => ({
          ...s,
          rate: htOut.rateAmount!,
          linkedTariffId: htOut.id,
          linkedSource: formatTariffSource(htOut),
        }));
      }
    } else if (concept.id === 'pda-crew-transport') {
      const trLocal = pickMinRate(crewTransportPool);
      const trAirport = pickMaxRate(crewTransportPool);
      const launchCrew = pickMinRate(crewLaunchPool);
      if (trLocal) {
        updated.currency = trLocal.currency;
        updated.linkedSource = formatTariffSource(trLocal);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'crew-tr-local' && trLocal?.rateAmount) {
          return {
            ...s,
            rate: trLocal.rateAmount,
            linkedTariffId: trLocal.id,
            linkedSource: formatTariffSource(trLocal),
          };
        }
        if (s.id === 'crew-tr-airport' && trAirport?.rateAmount) {
          return {
            ...s,
            rate: trAirport.rateAmount,
            linkedTariffId: trAirport.id,
            linkedSource: formatTariffSource(trAirport),
          };
        }
        return s;
      });
      if (launchCrew?.rateAmount) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'crew-launch-hire',
          () => ({
            id: 'crew-launch-hire',
            label: 'Crew Launch Hire (1-5 tripulantes)',
            labelEn: 'Crew Launch Hire',
            unitLabel: launchCrew.unitBase || 'Por servicio',
            calcMode: 'per_qty',
            rate: launchCrew.rateAmount!,
            qty: 0,
          }),
          {
            rate: launchCrew.rateAmount!,
            linkedTariffId: launchCrew.id,
            linkedSource: formatTariffSource(launchCrew),
          }
        );
      }
    } else if (concept.id === 'pda-crew-hotel') {
      const htLocal = pickMinRate(crewHotelPool);
      const htOut = pickMaxRate(crewHotelPool);
      if (htLocal) {
        updated.currency = htLocal.currency;
        updated.linkedSource = formatTariffSource(htLocal);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'crew-ht-local' && htLocal?.rateAmount) {
          return {
            ...s,
            rate: htLocal.rateAmount,
            linkedTariffId: htLocal.id,
            linkedSource: formatTariffSource(htLocal),
          };
        }
        if (s.id === 'crew-ht-out' && htOut?.rateAmount) {
          return {
            ...s,
            rate: htOut.rateAmount,
            linkedTariffId: htOut.id,
            linkedSource: formatTariffSource(htOut),
          };
        }
        return s;
      });
      if (crewMealsTariff?.rateAmount) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'crew-meals',
          () => ({
            id: 'crew-meals',
            label: 'Crew Meals (Alimentación)',
            labelEn: 'Crew Meals',
            unitLabel: crewMealsTariff.unitBase || 'Por tripulante',
            calcMode: 'per_qty',
            rate: crewMealsTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: crewMealsTariff.rateAmount!,
            linkedTariffId: crewMealsTariff.id,
            linkedSource: formatTariffSource(crewMealsTariff),
          }
        );
      }
      if (crewOtherCostTariff?.rateAmount) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'crew-other-cost',
          () => ({
            id: 'crew-other-cost',
            label: 'Other Crew Cost',
            labelEn: 'Other Crew Cost',
            unitLabel: crewOtherCostTariff.unitBase || 'Por trámite',
            calcMode: 'per_qty',
            rate: crewOtherCostTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: crewOtherCostTariff.rateAmount!,
            linkedTariffId: crewOtherCostTariff.id,
            linkedSource: formatTariffSource(crewOtherCostTariff),
          }
        );
      }
      if (crewAirTicketTariff?.rateAmount) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'crew-air-ticket',
          () => ({
            id: 'crew-air-ticket',
            label: 'Crew Air Ticket',
            labelEn: 'Crew Air Ticket',
            unitLabel: crewAirTicketTariff.unitBase || 'Por servicio',
            calcMode: 'per_qty',
            rate: crewAirTicketTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: crewAirTicketTariff.rateAmount!,
            linkedTariffId: crewAirTicketTariff.id,
            linkedSource: formatTariffSource(crewAirTicketTariff),
          }
        );
      }
      if (crewLostLuggageTariff?.rateAmount) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'crew-lost-luggage',
          () => ({
            id: 'crew-lost-luggage',
            label: 'Lost Luggage Assistance',
            labelEn: 'Lost Luggage Assistance',
            unitLabel: crewLostLuggageTariff.unitBase || 'Por servicio',
            calcMode: 'per_qty',
            rate: crewLostLuggageTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: crewLostLuggageTariff.rateAmount!,
            linkedTariffId: crewLostLuggageTariff.id,
            linkedSource: formatTariffSource(crewLostLuggageTariff),
          }
        );
      }
    }

    // 3D. Husbandry Charges Concepts (Husbandry Fee + Husbandry Services + CLS overrides)
    else if (concept.id === 'pda-husbandry-main') {
      if (husbAgencyFeeTariff || husbInspectorsTariff || husbTechniciansTariff) {
        const src = husbAgencyFeeTariff || husbInspectorsTariff || husbTechniciansTariff!;
        updated.currency = src.currency;
        updated.linkedSource = formatTariffSource(src);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'husb-inspectors' && husbInspectorsTariff?.rateAmount) {
          return {
            ...s,
            rate: husbInspectorsTariff.rateAmount,
            linkedTariffId: husbInspectorsTariff.id,
            linkedSource: formatTariffSource(husbInspectorsTariff),
          };
        }
        if (s.id === 'husb-technicians' && husbTechniciansTariff?.rateAmount) {
          return {
            ...s,
            rate: husbTechniciansTariff.rateAmount,
            linkedTariffId: husbTechniciansTariff.id,
            linkedSource: formatTariffSource(husbTechniciansTariff),
          };
        }
        if (s.id === 'husb-visits' && husbVisitsTariff?.rateAmount) {
          return {
            ...s,
            rate: husbVisitsTariff.rateAmount,
            linkedTariffId: husbVisitsTariff.id,
            linkedSource: formatTariffSource(husbVisitsTariff),
          };
        }
        return s;
      });
      if (husbAgencyFeeTariff?.rateAmount) {
        updated.subItems = upsertSubItem(
          updated.subItems,
          'husb-agency-fee',
          () => ({
            id: 'husb-agency-fee',
            label: 'Husbandry Agency Fee',
            labelEn: 'Husbandry Agency Fee',
            unitLabel: husbAgencyFeeTariff.unitBase || 'Por buque',
            calcMode: 'per_qty',
            rate: husbAgencyFeeTariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: husbAgencyFeeTariff.rateAmount!,
            linkedTariffId: husbAgencyFeeTariff.id,
            linkedSource: formatTariffSource(husbAgencyFeeTariff),
          }
        );
      }
      for (const { item, tariff } of extraHusbandryFeeItems) {
        if (!tariff.rateAmount) continue;
        updated.subItems = upsertSubItem(
          updated.subItems,
          `husb-fee-${item.id}`,
          () => ({
            id: `husb-fee-${item.id}`,
            label: item.label,
            labelEn: item.label,
            unitLabel: tariff.unitBase || 'Por servicio',
            calcMode: 'per_qty',
            rate: tariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: tariff.rateAmount!,
            linkedTariffId: tariff.id,
            linkedSource: formatTariffSource(tariff),
          }
        );
      }
    } else if (concept.id === 'pda-husbandry-logistics') {
      const hTrLocal = pickMinRate(husbTransportPool) || pickMinRate(crewTransportPool);
      const hTrOut = pickMaxRate(husbTransportPool) || pickMaxRate(crewTransportPool);
      const hHotel = pickMinRate(husbHotelPool) || pickMinRate(crewHotelPool);
      if (hTrLocal) {
        updated.currency = hTrLocal.currency;
        updated.linkedSource = formatTariffSource(hTrLocal);
      }
      updated.subItems = updated.subItems.map((s) => {
        if (s.id === 'husb-tr-local' && hTrLocal?.rateAmount) {
          return {
            ...s,
            rate: hTrLocal.rateAmount,
            linkedTariffId: hTrLocal.id,
            linkedSource: formatTariffSource(hTrLocal),
          };
        }
        if (s.id === 'husb-tr-out' && hTrOut?.rateAmount) {
          return {
            ...s,
            rate: hTrOut.rateAmount,
            linkedTariffId: hTrOut.id,
            linkedSource: formatTariffSource(hTrOut),
          };
        }
        if (s.id === 'husb-hotel' && hHotel?.rateAmount) {
          return {
            ...s,
            rate: hHotel.rateAmount,
            linkedTariffId: hHotel.id,
            linkedSource: formatTariffSource(hHotel),
          };
        }
        return s;
      });
      const existingHusbCodes = new Set(
        concepts.filter((c) => c.id.startsWith('pda-husb-')).map((c) => c.code)
      );
      for (const t of extraStandaloneHusbandryTariffs) {
        if (!t.rateAmount) continue;
        if (t.code && existingHusbCodes.has(t.code)) continue;
        updated.subItems = upsertSubItem(
          updated.subItems,
          `husb-svc-${t.id}`,
          () => ({
            id: `husb-svc-${t.id}`,
            label: t.optic || t.conceptEs,
            labelEn: t.conceptEn || t.optic || t.conceptEs,
            unitLabel: t.unitBase || 'Por servicio',
            calcMode: 'per_qty',
            rate: t.rateAmount!,
            qty: 0,
          }),
          {
            rate: t.rateAmount!,
            linkedTariffId: t.id,
            linkedSource: formatTariffSource(t),
          }
        );
      }
    } else if (concept.id.startsWith('pda-husb-')) {
      const targetCode = (concept.code || '').trim();
      const targetPdfNorm = normMatchText(concept.pdfTitle || concept.title);
      const matchedHusb = pickMinRate(
        resolveOperationalPool(directHusbandryTariffs, (t) => {
          if (targetCode && (t.code || '').trim() === targetCode) return true;
          const opticNorm = normMatchText(t.optic || t.conceptEn || t.conceptEs);
          return Boolean(targetPdfNorm && opticNorm && opticNorm === targetPdfNorm);
        })
      );
      if (matchedHusb?.rateAmount) {
        updated.currency = matchedHusb.currency;
        updated.linkedTariffId = matchedHusb.id;
        updated.linkedSource = formatTariffSource(matchedHusb);
        if (updated.mode === 'flat') {
          updated.flatRate = matchedHusb.rateAmount;
        } else if (updated.subItems.length > 0) {
          updated.subItems[0] = {
            ...updated.subItems[0],
            rate: matchedHusb.rateAmount,
            linkedTariffId: matchedHusb.id,
            linkedSource: formatTariffSource(matchedHusb),
          };
        }
      }
    }

    // 3E. Agency Charges Concepts (Strictly canonical Agenciamiento + CLS override!)
    else if (concept.id === 'pda-agency-fee' && agencyBaseTariff?.rateAmount) {
      updated.currency = agencyBaseTariff.currency;
      updated.linkedTariffId = agencyBaseTariff.id;
      updated.linkedSource = formatTariffSource(agencyBaseTariff);
      if (updated.mode === 'flat') {
        updated.flatRate = agencyBaseTariff.rateAmount;
      } else if (updated.subItems.length > 0) {
        updated.subItems[0] = {
          ...updated.subItems[0],
          rate: agencyBaseTariff.rateAmount,
          linkedTariffId: agencyBaseTariff.id,
          linkedSource: formatTariffSource(agencyBaseTariff),
        };
      }
    } else if (concept.id === 'pda-agency-extra-days' && agencyExtraDaysTariff?.rateAmount) {
      updated.currency = agencyExtraDaysTariff.currency;
      updated.linkedTariffId = agencyExtraDaysTariff.id;
      updated.linkedSource = formatTariffSource(agencyExtraDaysTariff);
      if (updated.mode === 'flat') {
        updated.flatRate = agencyExtraDaysTariff.rateAmount;
      } else if (updated.subItems.length > 0) {
        updated.subItems[0] = {
          ...updated.subItems[0],
          rate: agencyExtraDaysTariff.rateAmount,
          linkedTariffId: agencyExtraDaysTariff.id,
          linkedSource: formatTariffSource(agencyExtraDaysTariff),
        };
      }
    } else if (concept.id === 'pda-agency-extra-event' && agencyExtraBerthTariff?.rateAmount) {
      updated.currency = agencyExtraBerthTariff.currency;
      updated.linkedTariffId = agencyExtraBerthTariff.id;
      updated.linkedSource = formatTariffSource(agencyExtraBerthTariff);
      const pctMatch =
        `${agencyExtraBerthTariff.conceptEs} ${agencyExtraBerthTariff.conceptEn} ${agencyExtraBerthTariff.unitBase}`.match(
          /(\d+(?:\.\d+)?)\s*%/
        );
      const pctValue = pctMatch ? parseFloat(pctMatch[1]) : null;
      const matchesPctAmount =
        pctValue !== null &&
        Math.abs(agencyExtraBerthTariff.rateAmount - round2((resolvedBaseAgencyRate * pctValue) / 100)) <=
          1.5;

      if (updated.mode === 'flat') {
        if (matchesPctAmount && pctValue !== null) {
          updated.flatCalcMode = 'pct_agency';
          updated.flatRate = pctValue;
        } else {
          updated.flatCalcMode = 'fixed';
          updated.flatRate = agencyExtraBerthTariff.rateAmount;
        }
      }
    } else if (concept.id === 'pda-agency-fuel' && agencyOtherFeeTariff?.rateAmount) {
      updated.currency = agencyOtherFeeTariff.currency;
      updated.linkedTariffId = agencyOtherFeeTariff.id;
      updated.linkedSource = formatTariffSource(agencyOtherFeeTariff);
      if (updated.mode === 'flat') {
        updated.flatRate = agencyOtherFeeTariff.rateAmount;
      } else if (updated.subItems.length > 0) {
        updated.subItems[0] = {
          ...updated.subItems[0],
          rate: agencyOtherFeeTariff.rateAmount,
          linkedTariffId: agencyOtherFeeTariff.id,
          linkedSource: formatTariffSource(agencyOtherFeeTariff),
        };
      }
    } else if (concept.id.startsWith('pda-ag-')) {
      if (
        concept.id === 'pda-ag-crew-change-handling' &&
        updated.flatCalcMode === 'per_qty' &&
        !updated.flatCustomFormula &&
        (updated.flatQty ?? 1) === 1
      ) {
        updated.flatCalcMode = 'crew_total';
      }
      const canonicalMap: Record<string, string> = {
        'pda-ag-documentation-fee': 'ag-documentation-fee',
        'pda-ag-permitting-fee': 'ag-permitting-fee',
        'pda-ag-container-handling-fee': 'ag-container-handling-fee',
        'pda-ag-project-fee': 'ag-project-fee',
        'pda-ag-transportation-fee': 'ag-transportation-fee',
        'pda-ag-partner-agency-fee': 'ag-partner-agency-fee',
        'pda-ag-husbandry-agency-fee': 'hu-husbandry-agency-fee',
        'pda-ag-handling-technicians': 'hu-handling-technicians',
        'pda-ag-documentation-delivery': 'hu-documentation-delivery',
        'pda-ag-vetting-class': 'hu-vetting-class',
        'pda-ag-ship-sanitation': 'hu-ship-sanitation',
        'pda-ag-bunkering-fee': 'hu-bunkering-fee',
        'pda-ag-stores-provisions': 'hu-stores-provisions',
        'pda-ag-spare-parts': 'hu-spare-parts',
        'pda-ag-garbage-removal': 'hu-garbage-removal',
        'pda-ag-launch-hire': 'hu-launch-hire',
        'pda-ag-lube-oil-sample': 'hu-lube-oil-sample',
        'pda-ag-nautical-charts': 'hu-nautical-charts',
        'pda-ag-crew-change-handling': 'cc-crew-change-handling',
        'pda-ag-shore-leavers': 'cc-shore-leavers',
        'pda-ag-medical-attendance': 'cc-medical-attendance',
      };
      const canonicalId = canonicalMap[concept.id];
      const matchedAgencyTariff = canonicalId ? resolveCanonicalFee(canonicalId) : undefined;
      if (matchedAgencyTariff?.rateAmount) {
        updated.currency = matchedAgencyTariff.currency;
        updated.linkedTariffId = matchedAgencyTariff.id;
        updated.linkedSource = formatTariffSource(matchedAgencyTariff);
        if (updated.mode === 'flat') {
          updated.flatRate = matchedAgencyTariff.rateAmount;
        } else if (updated.subItems.length > 0) {
          updated.subItems[0] = {
            ...updated.subItems[0],
            rate: matchedAgencyTariff.rateAmount,
            linkedTariffId: matchedAgencyTariff.id,
            linkedSource: formatTariffSource(matchedAgencyTariff),
          };
        }
      }
    } else if (concept.id === 'pda-agency-additional-fees') {
      for (const { item, tariff } of extraAgencyFeeItems) {
        if (!tariff.rateAmount) continue;
        updated.subItems = upsertSubItem(
          updated.subItems,
          `ag-extra-${item.id}`,
          () => ({
            id: `ag-extra-${item.id}`,
            label: item.label,
            labelEn: item.label,
            unitLabel: tariff.unitBase || 'Por servicio',
            calcMode: 'per_qty',
            rate: tariff.rateAmount!,
            qty: 0,
          }),
          {
            rate: tariff.rateAmount!,
            linkedTariffId: tariff.id,
            linkedSource: formatTariffSource(tariff),
          }
        );
      }
    }

    return updated;
  });

  // Auto-attach "Honorarios Adicionales de Agenciamiento" ONLY for extra Agency items that don't already have a dedicated concept
  const dedicatedAgencyIds = new Set(syncedConcepts.map((c) => c.id));
  const canonicalToDedicatedId: Record<string, string> = {
    'ag-documentation-fee': 'pda-ag-documentation-fee',
    'ag-permitting-fee': 'pda-ag-permitting-fee',
    'ag-container-handling-fee': 'pda-ag-container-handling-fee',
    'ag-project-fee': 'pda-ag-project-fee',
    'ag-transportation-fee': 'pda-ag-transportation-fee',
    'ag-partner-agency-fee': 'pda-ag-partner-agency-fee',
  };
  const unmappedExtraAgencyFeeItems = extraAgencyFeeItems.filter(({ item }) => {
    const dedicatedId = canonicalToDedicatedId[item.id];
    return !dedicatedId || !dedicatedAgencyIds.has(dedicatedId);
  });
  if (
    unmappedExtraAgencyFeeItems.length > 0 &&
    !syncedConcepts.some((c) => c.id === 'pda-agency-additional-fees')
  ) {
    syncedConcepts.push({
      id: 'pda-agency-additional-fees',
      rubroId: 'agency',
      code: 'ISS-AGY-EXT',
      provider: 'Inchcape Shipping Services México',
      title: 'Honorarios Adicionales de Agenciamiento (Tarifario)',
      pdfTitle: 'Additional Agency Fees',
      currency: unmappedExtraAgencyFeeItems[0].tariff.currency,
      vatPct: 0,
      active: true,
      mode: 'breakdown',
      linkedSource: 'Agenciamiento / Tarifario',
      subItems: unmappedExtraAgencyFeeItems.map(({ item, tariff }) => ({
        id: `ag-extra-${item.id}`,
        label: item.label,
        labelEn: item.label,
        unitLabel: tariff.unitBase || 'Por servicio',
        calcMode: 'per_qty',
        rate: tariff.rateAmount!,
        qty: 0,
        linkedTariffId: tariff.id,
        linkedSource: formatTariffSource(tariff),
      })),
    });
  }

  // Auto-attach ANY remaining tariffs of the selected CLS that didn't map to a standard PDA slot
  // so 100% of the CLS client's negotiated rates are immediately available in the PDA!
  if (isCustomCls) {
    const unmatchedClsTariffs = clsClientTariffs.filter((t) => !appliedClsTariffIds.has(t.id));
    if (unmatchedClsTariffs.length > 0) {
      const clsDisplayName =
        unmatchedClsTariffs[0].clsClientName || form.principal || form.clsClientId || 'CLS';
      syncedConcepts.push({
        id: 'pda-cls-extra',
        rubroId: 'agency',
        code: 'ISS-CLS-EXT',
        provider: `Acuerdo CLS · ${clsDisplayName}`,
        title: `Tarifas Adicionales Acuerdo CLS (${clsDisplayName})`,
        pdfTitle: `CLS Agreement Charges (${clsDisplayName})`,
        currency: unmatchedClsTariffs[0].currency,
        vatPct: 0,
        active: true,
        mode: 'breakdown',
        linkedSource: `CLS ${clsDisplayName}`,
        subItems: unmatchedClsTariffs.map((t) => {
          const subId = `cls-extra-${t.id}`;
          const prevSub = prevClsExtraSubById.get(subId);
          return {
            id: subId,
            label: t.optic ? `${t.chapter} — ${t.optic}` : t.conceptEs,
            labelEn: t.conceptEn || t.optic || t.conceptEs,
            unitLabel: t.unitBase || 'Por servicio',
            calcMode: prevSub?.calcMode || 'per_qty',
            customFormula: prevSub?.customFormula,
            rate: t.rateAmount!,
            qty: prevSub?.qty ?? 0,
            linkedTariffId: t.id,
            linkedSource: formatTariffSource(t),
          };
        }),
      });
    }
  }

  return syncedConcepts;
}

export function buildOfficialPdaFilename(
  form: PdaFormData,
  portCode: string
): string {
  const clean = (s: string) =>
    (s || 'TBN')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'TBN';
  return `PDA-${clean(portCode)}-${clean(form.vesselName)}-${clean(form.purpose)}-${clean(form.product)}`;
}

export function normalizeOpsProductName(value: string): string {
  return (value || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

export interface OpsRateMatchResult {
  record: PdaOpsRateRecord;
  matchLevel: 'exact_terminal' | 'port_purpose' | 'port_general';
}

/**
 * Resolves the best saved operational cargo rate (MT/HR or CBM/HR) for the selected
 * Port + Terminal + Product + Purpose so Port Stay & Dockage auto-calculate on new PDAs.
 */
export function findBestOpsRate(
  opsRates: PdaOpsRateRecord[],
  query: {
    portId: string;
    terminalId?: string;
    product: string;
    purpose?: string;
  }
): OpsRateMatchResult | null {
  const targetProd = normalizeOpsProductName(query.product);
  if (!targetProd || !query.portId) return null;

  const targetTerm = (query.terminalId || 'all').trim() || 'all';
  const targetPurpose = (query.purpose || 'ALL').trim().toUpperCase();

  const portMatches = opsRates.filter(
    (r) => r.portId === query.portId && normalizeOpsProductName(r.product) === targetProd && r.opsRate > 0
  );
  if (portMatches.length === 0) return null;

  // 1. Exact Terminal + Exact Purpose
  if (targetTerm !== 'all') {
    const exactTermPurpose = portMatches.find(
      (r) => r.terminalId === targetTerm && r.purpose.toUpperCase() === targetPurpose
    );
    if (exactTermPurpose) return { record: exactTermPurpose, matchLevel: 'exact_terminal' };

    // 2. Exact Terminal + Any Purpose
    const exactTermAny = portMatches.find((r) => r.terminalId === targetTerm);
    if (exactTermAny) return { record: exactTermAny, matchLevel: 'exact_terminal' };
  }

  // 3. Port-wide ('all') + Exact Purpose
  const portAllPurpose = portMatches.find(
    (r) => (r.terminalId === 'all' || !r.terminalId) && r.purpose.toUpperCase() === targetPurpose
  );
  if (portAllPurpose) return { record: portAllPurpose, matchLevel: 'port_purpose' };

  // 4. Any terminal in port + Exact Purpose
  const anyTermPurpose = portMatches.find((r) => r.purpose.toUpperCase() === targetPurpose);
  if (anyTermPurpose) return { record: anyTermPurpose, matchLevel: 'port_purpose' };

  // 5. Most recently updated rate for this Port + Product
  return { record: portMatches[0], matchLevel: 'port_general' };
}

