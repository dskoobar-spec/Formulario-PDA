import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chapterPriority,
  convertCurrency,
  DEFAULT_VESSEL_VARS,
  evaluateTariffFormula,
  filterClsTariffs,
  filterPortTariffs,
  inferFormulaFromUnit,
  matchTrbBracket,
  parseTariffCsv,
  resolveDefaultOpticMeta,
  validateAgreementUpload,
  validateTariffInput,
} from './tariffLogic';
import type { TariffRecord } from './types';

test('parseTariffCsv parses updated 9-column workbook CSV (Code, Optic, Descripcion) and legacy 6-column CSV', () => {
  const csv9 = [
    'PUERTO,TERMINAL,CONCEPTO PRINCIPAL,Code,Optic,Descripcion,RUBRO / RANGO / CONDICIÓN,TARIFA ($),UNIDAD DE MEDIDA / CUOTA',
    'Coatzacoalcos,Todas,Puerto Fijo,PF-01,OPT-100,Derecho fijo de puerto,Embarcaciones en General,"$29,996.920",Por Arribo',
    'Lazaro Cardenas,"TUM I,II,III",Atraque,,,,Embarcaciones Car Carrier,$5.00,LOA x Factor x Hrs Estadia',
    'Coatzacoalcos,INNOPHOS,Atraque,,,,Embarcaciones en General,,LOA x Factor x Hrs Estadia',
    ',,,,,,,,',
  ].join('\r\n');

  const parsed9 = parseTariffCsv(csv9);
  assert.equal(parsed9.length, 3);
  assert.equal(parsed9[0].code, 'PF-01');
  assert.equal(parsed9[0].optic, 'OPT-100');
  assert.equal(parsed9[0].descripcion, 'Derecho fijo de puerto');
  assert.equal(parsed9[0].tarifa, 29996.92);
  assert.equal(parsed9[1].terminal, 'TUM I,II,III');
  assert.equal(parsed9[2].tarifa, null);

  const csv6 = [
    'PUERTO,TERMINAL,CONCEPTO PRINCIPAL,RUBRO / RANGO / CONDICIÓN,TARIFA ($),UNIDAD DE MEDIDA / CUOTA',
    'Progreso,,Pilotaje,Pilotaje Cruceros,$0.331,TRB x Factor xHrs',
  ].join('\n');
  const parsed6 = parseTariffCsv(csv6);
  assert.equal(parsed6.length, 1);
  assert.equal(parsed6[0].tarifa, 0.331);
});

test('evaluateTariffFormula computes real maritime formulas without eval', () => {
  const vars = { ...DEFAULT_VESSEL_VARS, TRB: 10000, LOA: 150, horas: 24, remolcadores: 2, montoCTM: 20000 };
  assert.equal(evaluateTariffFormula('LOA * tarifa * horas', 10.64, vars), 38304);
  assert.equal(evaluateTariffFormula('TRB * tarifa', 5.4, vars), 54000);
  assert.equal(evaluateTariffFormula('tarifa * horas * remolcadores', 60000, { ...vars, horas: 2 }), 240000);
  assert.equal(evaluateTariffFormula('montoCTM * (tarifa / 100)', 2.5, vars), 500);
});

test('inferFormulaFromUnit maps CSV units to correct expressions', () => {
  assert.equal(inferFormulaFromUnit('LOA x Factor x Hrs Estadia'), 'LOA * tarifa * horas');
  assert.equal(inferFormulaFromUnit('TRB x Factor'), 'TRB * tarifa');
  assert.equal(inferFormulaFromUnit('Tarifa x Hr x No. Remolcadores'), 'tarifa * horas * remolcadores');
  assert.equal(inferFormulaFromUnit('Por persona'), 'personas * tarifa');
});

test('matchTrbBracket accurately handles real Mexican CSV TRB ranges and edge typos', () => {
  assert.equal(matchTrbBracket('1300a a 15000 TRB', 14200), true);
  assert.equal(matchTrbBracket('150001 a 25000 TRB', 18500), true);
  assert.equal(matchTrbBracket('27001 o mayor', 30000), true);
  assert.equal(matchTrbBracket('menores a 3500 TRB', 2500), true);
  assert.equal(matchTrbBracket('mayores a 3500 TRB', 18500), true);
  assert.equal(matchTrbBracket('0 a 3000 TRB', 18500), false);
});

test('port disbursements remain constant regardless of CLS, while CLS Agency/Husbandry works in any port', () => {
  const records: TariffRecord[] = [
    {
      id: 'p1',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      terminalId: 'term-protexa',
      terminalName: 'PROTEXA',
      subterminalId: null,
      clsClientId: null,
      tariffCategory: 'port',
      chapter: 'Atraque',
      code: 'ATR-01',
      optic: 'OP-ATR',
      description: 'Atraque muelle comercial',
      conceptEs: 'Embarcaciones en General',
      conceptEn: 'General Vessels',
      cargoService: 'Gastos Portuarios / Navegación',
      unitBase: 'LOA x Factor x Hrs Estadia',
      formulaExpr: 'LOA * tarifa * horas',
      conditionNote: '1a Posición',
      currency: 'MXN',
      rateAmount: 10.64,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: 'PROTEXA',
      isPublic: true,
      updatedAt: '2026-01-01',
    },
    {
      id: 'c1',
      portId: null,
      portName: null,
      terminalId: null,
      subterminalId: null,
      clsClientId: 'cls-maersk',
      clsClientName: 'Maersk / APM Global CLS',
      tariffCategory: 'cls',
      chapter: 'Agenciamiento',
      code: 'CLS-01',
      optic: 'OP-AGY',
      description: 'Agency Fee',
      conceptEs: 'Honorarios de Agenciamiento Buque Contenedor',
      conceptEn: 'Container Vessel Agency Fee',
      cargoService: 'Agenciamiento',
      unitBase: 'Por escala',
      formulaExpr: 'tarifa',
      conditionNote: 'Aplica en cualquier puerto de México',
      currency: 'USD',
      rateAmount: 2850,
      effectiveDate: '2026-01-01',
      validUntil: '2026-12-31',
      operatorRef: 'CLS-MAERSK-01',
      isPublic: true,
      updatedAt: '2026-01-01',
    },
  ];

  const portRows = filterPortTariffs(records, {
    portId: 'coatzacoalcos',
    terminalId: 'all',
    subterminalId: 'all',
    chapter: 'all',
    clsClientId: 'cls-maersk',
    cargoService: 'all',
    includeGeneralFederal: true,
    searchQuery: '',
    roe: 20,
  });
  assert.equal(portRows.length, 1);

  const clsRowsAtAnyPort = filterClsTariffs(records, {
    clsClientId: 'cls-maersk',
    portId: 'lazaro-cardenas',
    cargoService: 'all',
    searchQuery: '',
  });
  assert.equal(clsRowsAtAnyPort.length, 1);
  assert.equal(clsRowsAtAnyPort[0].id, 'c1');
});

test('convertCurrency, Optic defaults, and validators behave accurately', () => {
  const dual = convertCurrency(20000, 'MXN', 20);
  assert.equal(dual.usd, 1000);
  assert.equal(resolveDefaultOpticMeta('Pilotaje').code, 'OPT-PIL06');
  assert.equal(validateTariffInput({ tariffCategory: 'cls', clsClientId: '' }).length > 0, true);
  assert.equal(
    validateAgreementUpload({ title: 'Test', clsClientId: 'cls-maersk', fileName: 'bad.exe', fileSize: 100 }).length > 0,
    true
  );
});

test('chapterPriority enforces exact maritime disbursement order requested by user', () => {
  const shuffled = [
    'SENASICA',
    'Remolcadores',
    'Puerto Variable',
    'Sanidad Internacional',
    'Arribo, Despacho o Fondeo Extra-Ordinario',
    'Pilotaje',
    'ANAM',
    'Atraque',
    'INAMI',
    'Amarradores',
    'Puerto Fijo',
    'Lanchaje',
    'Arribo, Despacho o Fondeo Ordinario',
  ];
  const sorted = [...shuffled].sort((a, b) => chapterPriority(a) - chapterPriority(b));
  assert.deepEqual(sorted, [
    'Arribo, Despacho o Fondeo Ordinario',
    'Arribo, Despacho o Fondeo Extra-Ordinario',
    'Puerto Fijo',
    'Puerto Variable',
    'Atraque',
    'Pilotaje',
    'Lanchaje',
    'Amarradores',
    'Remolcadores',
    'INAMI',
    'ANAM',
    'Sanidad Internacional',
    'SENASICA',
  ]);
});

test('PDA engine computes Port Charges, Agency extra days, custom formulas, and Crew Change auto-multiplication accurately', async () => {
  const {
    applyLiveTariffsToConcepts,
    calculatePda,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
    evaluateSafeCustomFormula,
  } = await import('./pdaEngine');

  const config = createDefaultPdaWorkspaceConfig();
  const baseForm = createDefaultPdaFormData(19.5, 'coatzacoalcos');

  // 1. Verify Port Charges + Agency Extra Days (> 72 hrs)
  const formWithCrew = {
    ...baseForm,
    grt: 23265,
    loa: 192.9,
    quantity: 1900,
    opsRate: 16, // ceil(1900/16) = 119 hrs => extra days after 72h = ceil((119-72)/24) = 2 days
    manualPortStay: false,
    roe: 19.5,
    crewOn: 3,
    crewOff: 2,
    inspectors: 1,
    technicians: 2,
  };

  const result = calculatePda(formWithCrew, config.defaultConcepts, config.rubros);
  assert.equal(result.effectivePortStayHours, 119);
  assert.ok(result.grandTotalUsd > 0);

  // Crew Charges auto-multiplied (Crew Change Protocol ON & OFF only):
  // ON-Signers: 3 * 100 = 300
  // OFF-Signers: 2 * 100 = 200
  // Total Crew main = 500 USD
  const crewRubro = result.rubros.find((r) => r.rubro.id === 'crew');
  assert.ok(crewRubro);
  const crewMain = crewRubro.concepts.find((i) => i.concept.id === 'pda-crew-main');
  assert.ok(crewMain);
  assert.equal(crewMain.totalUsd, 500);

  // Husbandry Charges auto-multiplied:
  // Inspectors: 1 * 180 = 180
  // Technicians: 2 * 195 = 390
  // Total Husbandry main = 570 USD
  const husbRubro = result.rubros.find((r) => r.rubro.id === 'husbandry');
  assert.ok(husbRubro);
  const husbMain = husbRubro.concepts.find((i) => i.concept.id === 'pda-husbandry-main');
  assert.ok(husbMain);
  assert.equal(husbMain.totalUsd, 570);

  // Agency extra days: 2 extra days * $350 = $700
  const agencyRubro = result.rubros.find((r) => r.rubro.id === 'agency');
  assert.ok(agencyRubro);
  const extraDays = agencyRubro.concepts.find((i) => i.concept.id === 'pda-agency-extra-days');
  assert.ok(extraDays);
  assert.equal(extraDays.totalUsd, 700);

  // 2. Verify safe custom formula evaluation
  const customVal = evaluateSafeCustomFormula('RATE * (ON + OFF) + INSPECTORS * 50', {
    RATE: 100,
    QTY: 1,
    GRT: 20000,
    DWT: 30000,
    LOA: 180,
    BEAM: 28,
    HRS: 72,
    TUG_HRS: 2.5,
    ROE: 19.5,
    ON: 3,
    OFF: 2,
    CREW: 5,
    INSPECTORS: 2,
    TECHNICIANS: 1,
    AGENCY_FEE: 3500,
  });
  assert.equal(customVal, 600);

  // 3. Verify live tariff sync applies DB port/agency tariffs cleanly
  const sampleTariffs: TariffRecord[] = [
    {
      id: 't-pf',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      terminalId: null,
      terminalName: null,
      subterminalId: null,
      clsClientId: null,
      tariffCategory: 'port',
      chapter: 'Puerto Fijo',
      code: 'PF-01',
      optic: 'OPT-02',
      description: 'Cuota fija',
      conceptEs: 'Embarcaciones en General',
      conceptEn: 'General',
      cargoService: 'Gastos Portuarios',
      unitBase: 'Por Arribo',
      formulaExpr: 'tarifa',
      conditionNote: '',
      currency: 'MXN',
      rateAmount: 31250,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: 'ASIPONA',
      isPublic: true,
      updatedAt: '2026-01-01',
    },
    {
      id: 't-ag',
      portId: null,
      portName: null,
      terminalId: null,
      terminalName: null,
      subterminalId: null,
      clsClientId: 'cls-direct',
      tariffCategory: 'cls',
      chapter: 'Agenciamiento',
      code: 'AG-01',
      optic: 'OPT-AG',
      description: 'Agency Fee',
      conceptEs: 'Agency Fee Base',
      conceptEn: 'Base Agency Fee',
      cargoService: 'Agenciamiento',
      unitBase: 'Por escala',
      formulaExpr: 'tarifa',
      conditionNote: '',
      currency: 'USD',
      rateAmount: 3800,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: 'ISS',
      isPublic: true,
      updatedAt: '2026-01-01',
    },
  ];
  const synced = applyLiveTariffsToConcepts(
    config.defaultConcepts,
    sampleTariffs,
    formWithCrew,
    [
      {
        id: 'coatzacoalcos',
        code: 'COA',
        name: 'Coatzacoalcos',
        state: 'Veracruz',
        coast: 'Golfo',
        authority: 'ASIPONA Coatzacoalcos',
        updatedAt: '2026-01-01',
      },
    ],
    []
  );
  const portDues = synced.find((c) => c.id === 'pda-port-dues');
  assert.equal(portDues?.subItems.find((s) => s.id === 'port-fixed')?.rate, 31250);
  const agencyFee = synced.find((c) => c.id === 'pda-agency-fee');
  assert.equal(agencyFee?.flatRate, 3800);
});

test('findBestOpsRate matches saved product-by-port operational rates by specificity and drives automatic Port Stay calculation', async () => {
  const {
    calculatePda,
    computeEffectivePortStayHours,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
    findBestOpsRate,
  } = await import('./pdaEngine');

  const rates = [
    {
      id: 'r-port-general',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      terminalId: '',
      terminalName: '',
      product: 'METHANOL',
      purpose: 'ALL',
      vesselType: '',
      opsRate: 250,
      opsRateUnit: 'MT/HR',
      quantityUnit: 'MT',
      notes: 'Promedio general puerto',
      source: 'manual' as const,
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'r-port-discharge',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      terminalId: '',
      terminalName: '',
      product: 'METHANOL',
      purpose: 'DISCHARGE',
      vesselType: 'Tanker / Chemical',
      opsRate: 300,
      opsRateUnit: 'MT/HR',
      quantityUnit: 'MT',
      notes: 'Descarga estándar',
      source: 'pda_saved' as const,
      updatedAt: '2026-12-02T00:00:00Z',
    },
    {
      id: 'r-terminal-exact',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      terminalId: 'term-pajaritos',
      terminalName: 'Pajaritos',
      product: 'Methanol',
      purpose: 'DISCHARGE',
      vesselType: 'Tanker / Chemical',
      opsRate: 400,
      opsRateUnit: 'MT/HR',
      quantityUnit: 'MT',
      notes: 'Muelle Pajaritos',
      source: 'manual' as const,
      updatedAt: '2026-12-03T00:00:00Z',
    },
  ];

  // Exact terminal + purpose wins
  const exact = findBestOpsRate(rates, {
    portId: 'coatzacoalcos',
    terminalId: 'term-pajaritos',
    product: '  methanol  ',
    purpose: 'DISCHARGE',
  });
  assert.equal(exact?.record.id, 'r-terminal-exact');
  assert.equal(exact?.matchLevel, 'exact_terminal');

  // Port + purpose wins over general port rate
  const portPurpose = findBestOpsRate(rates, {
    portId: 'coatzacoalcos',
    terminalId: 'other-term',
    product: 'METHANOL',
    purpose: 'DISCHARGE',
  });
  assert.equal(portPurpose?.record.id, 'r-port-discharge');
  assert.equal(portPurpose?.matchLevel, 'port_purpose');

  // General port fallback wins when purpose differs (e.g. LOAD)
  const portGeneral = findBestOpsRate(rates, {
    portId: 'coatzacoalcos',
    terminalId: '',
    product: 'METHANOL',
    purpose: 'LOAD',
  });
  assert.equal(portGeneral?.record.id, 'r-port-general');
  assert.equal(portGeneral?.matchLevel, 'port_general');

  // Different port returns null
  const noMatch = findBestOpsRate(rates, {
    portId: 'veracruz',
    terminalId: '',
    product: 'METHANOL',
    purpose: 'DISCHARGE',
  });
  assert.equal(noMatch, null);

  // Applying saved rate (400 MT/HR) to 12,000 MT automatically yields 30 hrs Port Stay
  const cfg = createDefaultPdaWorkspaceConfig();
  const base = createDefaultPdaFormData(19.5, 'coatzacoalcos');
  const autoForm = {
    ...base,
    product: 'METHANOL',
    quantity: 12000,
    opsRate: exact!.record.opsRate,
    manualPortStay: false,
  };
  const stay = computeEffectivePortStayHours(autoForm);
  assert.equal(stay.hours, 30);
  assert.equal(stay.days, 2);
  const calc = calculatePda(autoForm, cfg.defaultConcepts, cfg.rubros);
  assert.equal(calc.effectivePortStayHours, 30);
  const agencyRubro = calc.rubros.find((r) => r.rubro.id === 'agency');
  const extraDays = agencyRubro?.concepts.find((c) => c.concept.id === 'pda-agency-extra-days');
  // 30 hrs <= 72 hrs => 0 extra agency days
  assert.equal(extraDays?.totalUsd, 0);
});

test('serviceDirectory defines exact Agency Fee (10), Husbandry Fee (12), and Crew Change Fee (3) chapters inside Agenciamiento while keeping standalone Husbandry/Crew tabs separate', async () => {
  const {
    AGENCY_FEE_CHAPTERS,
    buildAgencyChapterConceptGroups,
    classifyAgencyFeeChapter,
    classifyClsPillar,
    classifyServiceKind,
    matchServiceDirectoryItem,
  } = await import('./serviceDirectory');

  assert.equal(AGENCY_FEE_CHAPTERS.agency_fee.heading, 'Agency Fee');
  assert.equal(AGENCY_FEE_CHAPTERS.agency_fee.items.length, 10);
  assert.equal(AGENCY_FEE_CHAPTERS.husbandry_fee.heading, 'Husbandry Fee');
  assert.equal(AGENCY_FEE_CHAPTERS.husbandry_fee.items.length, 12);
  assert.equal(AGENCY_FEE_CHAPTERS.crew_change_fee.heading, 'Crew Change Fee');
  assert.equal(AGENCY_FEE_CHAPTERS.crew_change_fee.items.length, 3);

  const makeTariff = (
    id: string,
    optic: string,
    chapter = 'Agency Fee',
    cargoService = 'Agenciamiento (Agency Fee)'
  ): TariffRecord => ({
    id,
    portId: null,
    portName: null,
    terminalId: null,
    terminalName: null,
    subterminalId: null,
    clsClientId: 'cls-direct',
    tariffCategory: 'cls',
    chapter,
    code: id,
    optic,
    description: optic,
    conceptEs: optic,
    conceptEn: optic,
    cargoService,
    unitBase: 'Por escala',
    formulaExpr: 'tarifa',
    conditionNote: '',
    currency: 'USD',
    rateAmount: 250,
    effectiveDate: '2026-01-01',
    validUntil: null,
    operatorRef: 'ISS',
    isPublic: true,
    updatedAt: '2026-01-01',
  });

  // Agenciamiento fee chapters (Agency Fee, Husbandry Fee, Crew Change Fee) stay inside the Agenciamiento tab
  const extraDays = makeTariff('t1', 'Agency Fee - Extra Days', 'Agency Fee');
  assert.equal(classifyServiceKind(extraDays), 'agency');
  assert.equal(classifyAgencyFeeChapter(extraDays), 'agency_fee');
  assert.equal(matchServiceDirectoryItem(extraDays)?.label, 'Agency Fee - Extra Days');

  const permiting = makeTariff('t2', 'Permiting Fee', 'Agency Fee');
  assert.equal(matchServiceDirectoryItem(permiting)?.id, 'ag-permitting-fee');

  const docDelivery = makeTariff('t3', 'Documentation Delivery Fee', 'Husbandry Fee');
  assert.equal(classifyServiceKind(docDelivery), 'agency');
  assert.equal(classifyAgencyFeeChapter(docDelivery), 'husbandry_fee');
  assert.equal(matchServiceDirectoryItem(docDelivery)?.id, 'hu-documentation-delivery');

  const storesTypo = makeTariff('t4', 'Strores / Provisions Fee', 'Husbandry Fee');
  assert.equal(matchServiceDirectoryItem(storesTypo)?.id, 'hu-stores-provisions');

  const launchTypo = makeTariff('t5', 'Launch Hire Cordination Fee', 'Husbandry Fee');
  assert.equal(matchServiceDirectoryItem(launchTypo)?.id, 'hu-launch-hire');

  const medical = makeTariff('t6', 'Medical Attendance Fee', 'Crew Change Fee');
  assert.equal(classifyServiceKind(medical), 'agency');
  assert.equal(classifyAgencyFeeChapter(medical), 'crew_change_fee');
  assert.equal(classifyClsPillar(medical), 'Crew Change Services');
  assert.equal(matchServiceDirectoryItem(medical)?.id, 'cc-medical-attendance');

  const shoreLeavers = makeTariff('t7', 'Handling Fee Shore Leavers', 'Crew Change Fee');
  assert.equal(matchServiceDirectoryItem(shoreLeavers)?.id, 'cc-shore-leavers');

  // Standalone Husbandry Services & Crew Change Services route to their own dedicated tabs
  const standaloneHusb = makeTariff(
    't8',
    'Transporte Local Puerto-Hotel',
    'Husbandry Services',
    'Husbandry Services'
  );
  assert.equal(classifyServiceKind(standaloneHusb), 'husbandry');

  const standaloneCrew = makeTariff(
    't9',
    'Traslado Aeropuerto Veracruz',
    'Crew Change Services',
    'Crew Change Services'
  );
  assert.equal(classifyServiceKind(standaloneCrew), 'crew_change');

  // Unmatched custom item is preserved in trailing "Otros conceptos" bucket
  const customMisc = makeTariff('t10', 'Custom Special Escort', 'Crew Change Fee');
  const crewGroups = buildAgencyChapterConceptGroups(
    [medical, shoreLeavers, customMisc],
    'crew_change_fee'
  );
  assert.equal(crewGroups.length, 4);
  assert.equal(crewGroups[2].items.length, 1); // Medical Attendance Fee
  assert.equal(crewGroups[3].isOther, true);
  assert.equal(crewGroups[3].items.length, 1);
});

test('applyLiveTariffsToConcepts links exact Agency Fee (3500 even when Extra Berth 700 sorts first), CLS overrides, Crew, Husbandry, and vessel-type Port tariffs', async () => {
  const {
    applyLiveTariffsToConcepts,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
  } = await import('./pdaEngine');

  const cfg = createDefaultPdaWorkspaceConfig();
  const baseTariff = (overrides: Partial<TariffRecord>): TariffRecord => ({
    id: 't-base',
    portId: null,
    portName: null,
    terminalId: null,
    terminalName: null,
    subterminalId: null,
    clsClientId: 'cls-direct',
    clsClientName: 'Tarifa Directa',
    tariffCategory: 'cls',
    chapter: 'Agenciamiento',
    code: 'CODE',
    optic: 'Agency Fee',
    description: '',
    conceptEs: 'Tarifa fija',
    conceptEn: 'Tarifa fija',
    cargoService: 'Agenciamiento (Agency Fee)',
    unitBase: 'Por Buque',
    formulaExpr: 'tarifa',
    conditionNote: '',
    currency: 'USD',
    rateAmount: 0,
    effectiveDate: '2026-01-01',
    validUntil: null,
    operatorRef: 'ISS',
    isPublic: true,
    updatedAt: '2026-01-01',
    ...overrides,
  });

  // Deliberately put Extra Berth ($700, "20% Agency Fee") BEFORE Agency Fee ($3500) to reproduce the exact SQLite alphabetical order bug!
  const allTariffs: TariffRecord[] = [
    baseTariff({
      id: 'ag-extra-berth',
      optic: 'Agency Fee - Extra Berth',
      conceptEs: '20% Agency Fee',
      rateAmount: 700,
    }),
    baseTariff({
      id: 'ag-extra-days',
      optic: 'Agency Fee - extra Days',
      conceptEs: 'Tarifa fija',
      rateAmount: 425,
    }),
    baseTariff({
      id: 'ag-other',
      optic: 'Other Agency Fee',
      conceptEs: 'Tarifa fija',
      rateAmount: 125,
    }),
    baseTariff({
      id: 'ag-main',
      optic: 'Agency Fee',
      conceptEs: 'Tarifa fija',
      rateAmount: 3500,
    }),
    baseTariff({
      id: 'ag-doc',
      optic: 'Documentation Fee',
      conceptEs: 'Tarifa fija',
      rateAmount: 250,
    }),
    // CLS Cassiopeia override
    baseTariff({
      id: 'cls-cass-ag',
      clsClientId: 'cls-cassiopeia',
      clsClientName: 'Cassiopeia',
      optic: 'Agency Fee',
      conceptEs: 'Agenciamiento — Agency Fee',
      rateAmount: 1300,
    }),
    baseTariff({
      id: 'cls-cass-oktb',
      clsClientId: 'cls-cassiopeia',
      clsClientName: 'Cassiopeia',
      chapter: 'OKTB',
      optic: 'Issue _ OKTB',
      conceptEs: 'OKTB',
      rateAmount: 50,
    }),
    baseTariff({
      id: 'cls-cass-tr',
      clsClientId: 'cls-cassiopeia',
      clsClientName: 'Cassiopeia',
      chapter: 'Transporte',
      optic: 'Crew Shore Transportation',
      conceptEs: 'Transporte',
      rateAmount: 90,
    }),
    // Direct Crew Change Services
    baseTariff({
      id: 'crew-imm',
      chapter: 'Crew Change Services',
      cargoService: 'Crew Change Services',
      optic: 'Crew Inmmigration / Custom',
      rateAmount: 100,
    }),
    baseTariff({
      id: 'crew-oktb',
      chapter: 'Crew Change Services',
      cargoService: 'Crew Change Services',
      optic: 'Issue _ OKTB',
      rateAmount: 130,
    }),
    baseTariff({
      id: 'crew-tr-1',
      chapter: 'Crew Change Services',
      cargoService: 'Crew Change Services',
      optic: 'Crew Shore Transportation',
      rateAmount: 100,
    }),
    baseTariff({
      id: 'crew-tr-2',
      chapter: 'Crew Change Services',
      cargoService: 'Crew Change Services',
      optic: 'Crew Shore Transportation',
      rateAmount: 120,
    }),
    baseTariff({
      id: 'crew-launch',
      chapter: 'Crew Change Services',
      cargoService: 'Crew Change Services',
      optic: 'Crew Launch Hire',
      rateAmount: 850,
    }),
    // Husbandry Fee
    baseTariff({
      id: 'hu-tech',
      chapter: 'Husbandry Fee',
      optic: 'Handling Fee Technicians',
      rateAmount: 215,
    }),
    // Port Tariffs: Coatzacoalcos Vessel-type specific + Sanidad + SENASICA
    baseTariff({
      id: 'port-pv-com',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      clsClientId: null,
      tariffCategory: 'port',
      chapter: 'Puerto Variable',
      optic: 'PORT DUES - VARIABLE',
      conceptEs: 'Embarcaciones Comerciales',
      currency: 'MXN',
      rateAmount: 5.4,
    }),
    baseTariff({
      id: 'port-pv-pet',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      clsClientId: null,
      tariffCategory: 'port',
      chapter: 'Puerto Variable',
      optic: 'PORT DUES - VARIABLE',
      conceptEs: 'Embarcaciones Petroleras',
      currency: 'MXN',
      rateAmount: 6.44,
    }),
    baseTariff({
      id: 'port-sanidad',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      clsClientId: null,
      tariffCategory: 'port',
      chapter: 'Sanidad Internacional',
      optic: 'MARITIME SANITATION',
      conceptEs: 'Servicio de Fumigacion',
      currency: 'MXN',
      rateAmount: 12760,
    }),
    baseTariff({
      id: 'port-senasica',
      portId: 'coatzacoalcos',
      portName: 'Coatzacoalcos',
      clsClientId: null,
      tariffCategory: 'port',
      chapter: 'SENASICA',
      optic: 'QUARANTINE (SENASICA)',
      conceptEs: 'Servicio de Quarentine',
      currency: 'MXN',
      rateAmount: 900,
    }),
  ];

  const ports = [
    {
      id: 'coatzacoalcos',
      code: 'COA',
      name: 'Coatzacoalcos',
      state: 'Veracruz',
      coast: 'Golfo',
      authority: 'ASIPONA Coatzacoalcos',
      updatedAt: '2026-01-01',
    },
  ];

  // 1) Direct Tanker vessel -> Agency Fee MUST be 3500 (not 700!), Puerto Variable MUST be 6.44 (Petroleras), Sanidad MUST be 12760, Crew OKTB 130, Technicians 215
  const directTankerForm = {
    ...createDefaultPdaFormData(19.5, 'coatzacoalcos'),
    vesselType: 'Tanker / Chemical',
    clsClientId: 'cls-direct',
  };
  const syncedDirect = applyLiveTariffsToConcepts(
    cfg.defaultConcepts,
    allTariffs,
    directTankerForm,
    ports,
    []
  );
  assert.equal(syncedDirect.find((c) => c.id === 'pda-agency-fee')?.flatRate, 3500);
  assert.equal(syncedDirect.find((c) => c.id === 'pda-agency-extra-days')?.flatRate, 425);
  assert.equal(syncedDirect.find((c) => c.id === 'pda-agency-fuel')?.flatRate, 125);
  assert.equal(syncedDirect.find((c) => c.id === 'pda-ag-documentation-fee')?.flatRate, 250);
  assert.equal(
    syncedDirect
      .find((c) => c.id === 'pda-port-dues')
      ?.subItems.find((s) => s.id === 'port-variable')?.rate,
    6.44
  );
  assert.equal(
    syncedDirect.find((c) => c.id === 'pda-sanitation')?.subItems[0]?.rate,
    12760
  );
  assert.equal(
    syncedDirect
      .find((c) => c.id === 'pda-sanitation')
      ?.subItems.find((s) => s.id === 'san-senasica')?.rate,
    900
  );
  assert.equal(
    syncedDirect
      .find((c) => c.id === 'pda-crew-oktb')
      ?.subItems.find((s) => s.id === 'crew-oktb-on')?.rate,
    130
  );
  assert.equal(
    syncedDirect
      .find((c) => c.id === 'pda-crew-tr-local-on')
      ?.subItems.find((s) => s.id === 'tr-loc-on-1')?.rate,
    100
  );
  assert.equal(
    syncedDirect
      .find((c) => c.id === 'pda-husbandry-main')
      ?.subItems.find((s) => s.id === 'husb-technicians')?.rate,
    215
  );

  // 2) Switching to Dry Bulk + CLS Cassiopeia -> Agency Fee MUST be 1300, OKTB 50, Crew Transport 90, Puerto Variable 5.40 (Comerciales)
  const clsBulkForm = {
    ...directTankerForm,
    vesselType: 'Dry Bulk',
    clsClientId: 'cls-cassiopeia',
  };
  const syncedCls = applyLiveTariffsToConcepts(
    syncedDirect,
    allTariffs,
    clsBulkForm,
    ports,
    []
  );
  assert.equal(syncedCls.find((c) => c.id === 'pda-agency-fee')?.flatRate, 1300);
  assert.equal(
    syncedCls
      .find((c) => c.id === 'pda-crew-oktb')
      ?.subItems.find((s) => s.id === 'crew-oktb-on')?.rate,
    50
  );
  assert.equal(
    syncedCls
      .find((c) => c.id === 'pda-crew-tr-local-on')
      ?.subItems.find((s) => s.id === 'tr-loc-on-1')?.rate,
    90
  );
  assert.equal(
    syncedCls
      .find((c) => c.id === 'pda-port-dues')
      ?.subItems.find((s) => s.id === 'port-variable')?.rate,
    5.4
  );
});

test('PDA free custom formulas link dynamically to ON, OFF, INSPECTORS, TECHNICIANS, CANT, and math functions (CEIL/MAX/MIN/ROUND)', async () => {
  const {
    calculatePda,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
    formulaUsesCrewVars,
    validateCustomFormula,
  } = await import('./pdaEngine');

  const cfg = createDefaultPdaWorkspaceConfig();
  const baseForm = {
    ...createDefaultPdaFormData(19.5, 'coatzacoalcos'),
    grt: 20000,
    loa: 180,
    crewOn: 3,
    crewOff: 2,
    inspectors: 4,
    technicians: 5,
  };

  // Exact user scenario: Transporte Local ($100) with custom formula `TARIFA * ON * CANT` and 2 services in dropdown
  const customConcepts = cfg.defaultConcepts.map((concept) => {
    if (concept.id === 'pda-crew-tr-local-on') {
      return {
        ...concept,
        subItems: concept.subItems.map((s) => {
          if (s.id === 'tr-loc-on-1') {
            return {
              ...s,
              rate: 100,
              qty: 2,
              calcMode: 'custom_formula' as const,
              customFormula: 'TARIFA * ON * CANT',
            };
          }
          return s;
        }),
      };
    }
    if (concept.id === 'pda-crew-tr-foraneo-on') {
      return {
        ...concept,
        subItems: concept.subItems.map((s) => {
          if (s.id === 'tr-for-on-1') {
            return {
              ...s,
              rate: 250,
              qty: 1,
              calcMode: 'custom_formula' as const,
              customFormula: 'TARIFA * CEIL((ON + OFF) / 4) * CANT',
            };
          }
          return s;
        }),
      };
    }
    if (concept.id === 'pda-husbandry-main') {
      return {
        ...concept,
        subItems: concept.subItems.map((s) => {
          if (s.id === 'husb-inspectors') {
            return {
              ...s,
              rate: 150,
              qty: 2,
              calcMode: 'custom_formula' as const,
              customFormula: 'TARIFA * INSPECTORS * CANT + TECHNICIANS * 10',
            };
          }
          return s;
        }),
      };
    }
    return concept;
  });

  const calc1 = calculatePda(baseForm, customConcepts, cfg.rubros);
  const crewRubro1 = calc1.rubros.find((r) => r.rubro.id === 'crew');
  const local1 = crewRubro1?.concepts
    .find((c) => c.concept.id === 'pda-crew-tr-local-on')
    ?.subItems.find((s) => s.subItem.id === 'tr-loc-on-1');
  const foreign1 = crewRubro1?.concepts
    .find((c) => c.concept.id === 'pda-crew-tr-foraneo-on')
    ?.subItems.find((s) => s.subItem.id === 'tr-for-on-1');

  // Transporte Local: 100 * 3 (ON) * 2 (CANT) = 600 USD
  assert.equal(local1?.amountUsd, 600);
  assert.equal(local1?.isAutoLinkedCrew, true);

  // Transporte Foráneo: 250 * CEIL((3 + 2) / 4) * 1 = 250 * 2 = 500 USD
  assert.equal(foreign1?.amountUsd, 500);
  assert.equal(foreign1?.isAutoLinkedCrew, true);

  // Husbandry Inspectors formula using INSPECTORS and TECHNICIANS full names: 150 * 4 * 2 + 5 * 10 = 1250 USD
  const husbRubro1 = calc1.rubros.find((r) => r.rubro.id === 'husbandry');
  const husbMain1 = husbRubro1?.concepts.find((c) => c.concept.id === 'pda-husbandry-main');
  const insp1 = husbMain1?.subItems.find((s) => s.subItem.id === 'husb-inspectors');
  assert.equal(insp1?.amountUsd, 1250);
  assert.equal(insp1?.isAutoLinkedCrew, true);

  // Automatic recalculation when user increases ON from 3 to 5 in Crew Change menu:
  const calc2 = calculatePda({ ...baseForm, crewOn: 5 }, customConcepts, cfg.rubros);
  const local2 = calc2.rubros
    .find((r) => r.rubro.id === 'crew')
    ?.concepts.find((c) => c.concept.id === 'pda-crew-tr-local-on')
    ?.subItems.find((s) => s.subItem.id === 'tr-loc-on-1');
  // 100 * 5 (ON) * 2 (CANT) = 1000 USD
  assert.equal(local2?.amountUsd, 1000);

  // Validation catches unknown variables and syntax errors cleanly without throwing
  const badVar = validateCustomFormula('TARIFA * INVALID_VAR', { TARIFA: 100 });
  assert.equal(badVar.valid, false);
  assert.deepEqual(badVar.unknownVars, ['INVALID_VAR']);

  const badParen = validateCustomFormula('MAX(100, 200', { TARIFA: 100 });
  assert.equal(badParen.valid, false);

  const okFn = validateCustomFormula('MAX(TARIFA * ON, 400) + MIN(100, 50)', {
    TARIFA: 100,
    ON: 3,
  });
  assert.equal(okFn.valid, true);
  assert.equal(okFn.value, 450);

  assert.equal(formulaUsesCrewVars('TARIFA * ON * CANT'), true);
  assert.equal(formulaUsesCrewVars('TARIFA * INSPECTORS'), true);
  assert.equal(formulaUsesCrewVars('GRT * TARIFA'), false);
});

test('PDA CLS switching applies 100% of CLS tariffs (mapped + custom extra) and cleanly resets stale CLS rates when switching CLS or returning to Direct', async () => {
  const {
    applyLiveTariffsToConcepts,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
  } = await import('./pdaEngine');

  const cfg = createDefaultPdaWorkspaceConfig();
  const makeTariff = (overrides: Partial<TariffRecord>): TariffRecord => ({
    id: 't',
    portId: null,
    portName: null,
    terminalId: null,
    terminalName: null,
    subterminalId: null,
    clsClientId: 'cls-direct',
    clsClientName: 'Tarifa Directa',
    tariffCategory: 'cls',
    chapter: 'Agenciamiento',
    code: 'CODE',
    optic: 'Agency Fee',
    description: '',
    conceptEs: 'Agency Fee',
    conceptEn: 'Agency Fee',
    cargoService: 'Agenciamiento (Agency Fee)',
    unitBase: 'Por Buque',
    formulaExpr: 'tarifa',
    conditionNote: '',
    currency: 'USD',
    rateAmount: 0,
    effectiveDate: '2026-01-01',
    validUntil: null,
    operatorRef: 'ISS',
    isPublic: true,
    updatedAt: '2026-01-01',
    ...overrides,
  });

  const tariffs: TariffRecord[] = [
    makeTariff({ id: 'd-ag', clsClientId: 'cls-direct', optic: 'Agency Fee', rateAmount: 3500 }),
    // Cassiopeia with standard + custom extra tariff
    makeTariff({
      id: 'c1-ag',
      clsClientId: 'cls-cassiopeia',
      clsClientName: 'Cassiopeia',
      optic: 'Agency Fee',
      rateAmount: 1300,
    }),
    makeTariff({
      id: 'c1-oktb',
      clsClientId: 'cls-cassiopeia',
      clsClientName: 'Cassiopeia',
      chapter: 'OKTB',
      optic: 'Issue _ OKTB',
      rateAmount: 50,
    }),
    makeTariff({
      id: 'c1-custom',
      clsClientId: 'cls-cassiopeia',
      clsClientName: 'Cassiopeia',
      chapter: 'Seguridad Especial',
      optic: 'Special Port Escort',
      conceptEs: 'Escolta Especial CLS',
      conceptEn: 'Special Port Escort',
      rateAmount: 220,
    }),
    // Scorpio with different Agency Fee & OKTB and NO custom extra tariff
    makeTariff({
      id: 'c2-ag',
      clsClientId: 'cls-scorpio',
      clsClientName: 'Scorpio Management',
      optic: 'Agency Fee',
      rateAmount: 1600,
    }),
    makeTariff({
      id: 'c2-oktb',
      clsClientId: 'cls-scorpio',
      clsClientName: 'Scorpio Management',
      chapter: 'OKTB',
      optic: 'Issue _ OKTB',
      rateAmount: 75,
    }),
  ];

  const baseForm = createDefaultPdaFormData(19.5, 'coatzacoalcos');

  // 1) Select Cassiopeia -> Agency Fee 1300, OKTB 50, AND custom extra tariff attached under pda-cls-extra
  const withCass = applyLiveTariffsToConcepts(
    cfg.defaultConcepts,
    tariffs,
    { ...baseForm, clsClientId: 'cls-cassiopeia', principal: 'Cassiopeia' },
    [],
    []
  );
  assert.equal(withCass.find((c) => c.id === 'pda-agency-fee')?.flatRate, 1300);
  assert.equal(
    withCass.find((c) => c.id === 'pda-crew-oktb')?.subItems.find((s) => s.id === 'crew-oktb-on')?.rate,
    50
  );
  const cassExtra = withCass.find((c) => c.id === 'pda-cls-extra');
  assert.ok(cassExtra);
  assert.equal(cassExtra.subItems.length, 1);
  assert.equal(cassExtra.subItems[0].rate, 220);

  // 2) Switch to Scorpio -> Agency Fee 1600, OKTB 75, and Cassiopeia's extra concept removed
  const withScorpio = applyLiveTariffsToConcepts(
    withCass,
    tariffs,
    { ...baseForm, clsClientId: 'cls-scorpio', principal: 'Scorpio Management' },
    [],
    []
  );
  assert.equal(withScorpio.find((c) => c.id === 'pda-agency-fee')?.flatRate, 1600);
  assert.equal(
    withScorpio.find((c) => c.id === 'pda-crew-oktb')?.subItems.find((s) => s.id === 'crew-oktb-on')?.rate,
    75
  );
  assert.equal(withScorpio.find((c) => c.id === 'pda-cls-extra'), undefined);

  // 3) Switch back to Direct -> Agency Fee returns to 3500, and OKTB cleanly resets from 75 back to factory default 130 (not stuck at 75!)
  const backDirect = applyLiveTariffsToConcepts(
    withScorpio,
    tariffs,
    { ...baseForm, clsClientId: 'cls-direct', principal: 'TO BE ADVISED' },
    [],
    []
  );
  assert.equal(backDirect.find((c) => c.id === 'pda-agency-fee')?.flatRate, 3500);
  assert.equal(
    backDirect.find((c) => c.id === 'pda-crew-oktb')?.subItems.find((s) => s.id === 'crew-oktb-on')?.rate,
    130
  );
});

test('Crew Change & Husbandry sheets parse Tipo column into chapter, stay routed to their tab, and group directory strictly by Tipo', async () => {
  const { parseTabRows } = await import('./googleSheetsClient.ts');
  const { buildTipoDirectoryGroups, classifyServiceKind } = await import('./serviceDirectory.ts');

  // 1) Crew Change sheet with Tipo column + generic Rubro ("Tarifa Fija")
  const crewRows = [
    ['TIPO', 'Code', 'Optic', 'Descripcion', 'Rubro', 'Tarifa USD', 'Unidad'],
    ['Transporte', '1010002', 'Crew Shore Transportation', 'Traslado local', 'Tarifa Fija', '100', 'Por destino'],
    ['', '1010014', 'Crew Launch Hire', 'Lancha tripulación', 'Tarifa Fija', '850', 'Por servicio'],
    ['Alojamiento', '1010001', 'Crew Hotel / Accommodatio', 'Hotel tripulación', 'Tarifa Fija', '180', 'Por tripulante'],
    ['alojamiento', '1010004', 'Crew Meals', 'Alimentos', 'Tarifa Fija', '150', 'Por tripulante'],
  ];
  const parsedCrew = parseTabRows('Crew Change', crewRows, 'crew_change');
  assert.equal(parsedCrew.parsedRows.length, 4);
  assert.equal(parsedCrew.parsedRows[0].chapter, 'Transporte');
  assert.equal(parsedCrew.parsedRows[0].conceptEs, 'Crew Shore Transportation');
  // Blank Tipo cell inherits previous Tipo cleanly
  assert.equal(parsedCrew.parsedRows[1].chapter, 'Transporte');
  assert.equal(parsedCrew.parsedRows[2].chapter, 'Alojamiento');

  // 2) Husbandry sheet with Tipo column + blank Concepto column
  const husbRows = [
    ['TIPO', 'Code', 'Optic', 'Descripcion', 'Tarifa USD', 'Unidad'],
    ['Repuestos', '1012001', 'Spare Parts', 'Compra de repuestos', '250', 'Por escala'],
    ['Inspecciones', '1012020', 'Draft Survey', 'Inspección de calados', '450', 'Por servicio'],
    ['Repuestos', '1012011', 'Spare Parts Transport', 'Traslado de repuestos', '180', 'Por servicio'],
  ];
  const parsedHusb = parseTabRows('Husbandry', husbRows, 'husbandry');
  assert.equal(parsedHusb.parsedRows.length, 3);
  assert.equal(parsedHusb.parsedRows[0].chapter, 'Repuestos');
  assert.equal(parsedHusb.parsedRows[0].conceptEs, 'Spare Parts');
  assert.equal(parsedHusb.parsedRows[1].chapter, 'Inspecciones');
  assert.equal(parsedHusb.parsedRows[1].conceptEs, 'Draft Survey');

  // 3) classifyServiceKind keeps tariffs with custom Tipo (even "Agency Fee") routed strictly to Crew Change / Husbandry
  const toRecord = (
    id: string,
    chapter: string,
    conceptEs: string,
    optic: string,
    cargoService: string
  ): TariffRecord => ({
    id,
    portId: null,
    portName: null,
    terminalId: null,
    terminalName: null,
    subterminalId: null,
    subterminalName: null,
    clsClientId: 'cls-direct',
    clsClientName: 'Atención Directa (Sin CLS)',
    tariffCategory: 'cls',
    chapter,
    code: '',
    optic,
    description: '',
    conceptEs,
    conceptEn: conceptEs,
    cargoService,
    unitBase: 'Por servicio',
    formulaExpr: 'tarifa',
    conditionNote: '',
    currency: 'USD',
    rateAmount: 100,
    effectiveDate: '2026-01-01',
    validUntil: null,
    operatorRef: cargoService,
    isPublic: true,
    updatedAt: '2026-01-01',
  });

  const crewTariffs = parsedCrew.parsedRows.map((r, i) =>
    toRecord(`cc-${i}`, r.chapter, r.conceptEs, r.optic, 'Crew Change Services')
  );
  for (const t of crewTariffs) {
    assert.equal(classifyServiceKind(t), 'crew_change');
  }

  const husbTariffs = [
    ...parsedHusb.parsedRows.map((r, i) =>
      toRecord(`hu-${i}`, r.chapter, r.conceptEs, r.optic, 'Husbandry Services')
    ),
    toRecord('hu-edge', 'Agency Fee', 'Custom Husbandry Item', 'Custom', 'Husbandry Services'),
  ];
  for (const t of husbTariffs) {
    assert.equal(classifyServiceKind(t), 'husbandry');
  }

  // 4) buildTipoDirectoryGroups groups strictly by Tipo (case-insensitive merge) and integrates ONLY matching concepts
  const crewGroups = buildTipoDirectoryGroups(crewTariffs);
  assert.equal(crewGroups.length, 2);
  assert.equal(crewGroups[0].title, 'Transporte');
  assert.equal(crewGroups[0].items.length, 2);
  assert.equal(crewGroups[1].title, 'Alojamiento');
  assert.equal(crewGroups[1].items.length, 2);

  const husbGroups = buildTipoDirectoryGroups(husbTariffs.slice(0, 3));
  assert.equal(husbGroups.length, 2);
  assert.equal(husbGroups[0].title, 'Repuestos');
  assert.equal(husbGroups[0].items.length, 2);
  assert.equal(husbGroups[1].title, 'Inspecciones');
  assert.equal(husbGroups[1].items.length, 1);
});

test('Official Inchcape PDA PDF exporter always fits strictly on 1 vertical Letter page with paired 7-row grid and exact corporate legal footer', async () => {
  const {
    calculatePda,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
  } = await import('./pdaEngine.ts');
  const {
    buildOfficialPdaPdfDoc,
    buildOfficialPdaViewModel,
    fmtUsd,
  } = await import('./pdaPdfExporter.ts');

  const cfg = createDefaultPdaWorkspaceConfig();
  const baseForm = createDefaultPdaFormData(19.5, 'coatzacoalcos');
  const form = {
    ...baseForm,
    principal: 'BULK LINER & HEAVYLIFT TEAM',
    vesselName: 'HYUNDAI DUBAI',
    purpose: 'DISCHARGE',
    product: 'CARGO PROJECT',
    quantity: 1900,
    quantityUnit: 'CBM',
    opsRate: 16,
    opsRateUnit: 'CBM',
    dwt: 30136,
    grt: 23265,
    loa: 192.9,
    beam: 27.8,
    eta: 'TBC',
    crewOn: 4,
    crewOff: 3,
    inspectors: 2,
    technicians: 1,
    visibility: {
      ...baseForm.visibility,
      vesselType: false,
    },
  };

  // Activate concepts across ALL 4 rubros to stress-test 1-page vertical auto-fit!
  const calc = calculatePda(form, cfg.defaultConcepts, cfg.rubros);

  const exportParams = {
    filename: 'PDA-PRG-HYUNDAI_DUBAI-DISCHARGE-CARGO_PROJECT',
    portName: 'Progreso Yuc',
    terminalName: '',
    form,
    calc,
    pdfSettings: cfg.pdfSettings,
  };

  const vm = buildOfficialPdaViewModel(exportParams, new Date(2026, 10, 30));
  assert.equal(vm.dateText, 'Nov 30th, 2026.');
  assert.equal(vm.documentTitle, 'PROFORMA DISBURSEMENT ACCOUNT');

  // Exact paired 7-row alignment: Row 3 PURPOSE has null right cell when vesselType is hidden, GRT stays on Row 4 next to CARGO!
  assert.equal(vm.infoRows[0].left?.label, 'PRINCIPAL:');
  assert.equal(vm.infoRows[0].right?.label, 'VESSEL:');
  assert.equal(vm.infoRows[2].left?.label, 'PURPOSE:');
  assert.equal(vm.infoRows[2].right, null);
  assert.equal(vm.infoRows[3].left?.label, 'CARGO:');
  assert.equal(vm.infoRows[3].right?.label, 'GRT:');
  assert.equal(vm.infoRows[6].left?.label, 'PORT STAY:');
  assert.equal(vm.infoRows[6].right?.label, 'ETA:');

  // Exact corporate legal/bank footer preserved
  assert.ok(vm.officeTitle.includes('ISS Coatzacoalcos'));
  assert.ok(vm.bankLines.some((l) => l.includes('GB90CITI18500814230531')));
  assert.ok(vm.bankLines.some((l) => l.includes('CITIGB2L')));
  assert.ok(vm.bankLines.some((l) => l.includes('ISS MARINE SERVICES MEXICO SA DE CV')));
  assert.ok(vm.disclaimerMain.includes('DISCLAIMER'));
  assert.equal(fmtUsd(Number.NaN), '0.00');
  assert.equal(fmtUsd(undefined), '0.00');

  // Generate actual jsPDF document and assert strictly 1 single vertical page!
  const doc = await buildOfficialPdaPdfDoc(exportParams);
  assert.equal(doc.getNumberOfPages(), 1);
});

test('Harbor Master (Arribo, Fondeo, Despacho) supports inline Ordinario vs Extraordinario per item without extra rows and preserves selection across GRT changes', async () => {
  const {
    applyLiveTariffsToConcepts,
    calculatePda,
    createDefaultPdaConcepts,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
    resolveHarborMasterScheduleTariffs,
  } = await import('./pdaEngine.ts');

  const mkHmTariff = (
    id: string,
    chapter: string,
    conditionNote: string,
    rateAmount: number
  ): TariffRecord => ({
    id,
    portId: 'general',
    portName: 'General',
    terminalId: null,
    terminalName: null,
    subterminalId: null,
    tariffCategory: 'port',
    clsClientId: null,
    clsClientName: null,
    chapter,
    code: id.toUpperCase(),
    optic: chapter,
    description: chapter,
    conceptEs: conditionNote,
    conceptEn: conditionNote,
    cargoService: 'Derechos Federales',
    unitBase: 'Por Arribo',
    formulaExpr: 'tarifa',
    conditionNote,
    currency: 'MXN',
    rateAmount,
    effectiveDate: '2026-01-01',
    validUntil: null,
    operatorRef: 'SEMAR',
    isPublic: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  const tariffs = [
    mkHmTariff('hm-ord-15k', 'Arribo, Despacho o Fondeo Ordinario', '15000 a 25000 TRB', 5196.5),
    mkHmTariff('hm-ord-25k', 'Arribo, Despacho o Fondeo Ordinario', '25000 a 50000 TRB', 6166.5),
    mkHmTariff('hm-ext-15k', 'Arribo, Despacho o Fondeo Extra-Ordinario', '15000 a 25000 TRB', 10393.0),
    mkHmTariff('hm-ext-25k', 'Arribo, Despacho o Fondeo Extra-Ordinario', '25000 a 50000 TRB', 12333.0),
  ];

  const ports = [
    {
      id: 'coatzacoalcos',
      code: 'COA',
      name: 'Coatzacoalcos',
      state: 'Veracruz',
      coast: 'Golfo',
      authority: 'ASIPONA Coatzacoalcos',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const form20k = {
    ...createDefaultPdaFormData(20, 'coatzacoalcos'),
    grt: 20000,
  };

  // Resolve tariffs directly
  const resolved20k = resolveHarborMasterScheduleTariffs(tariffs, form20k);
  assert.equal(resolved20k.ordinary?.rateAmount, 5196.5);
  assert.equal(resolved20k.extraordinary?.rateAmount, 10393.0);

  // Toggle Arribo -> Extraordinario, Fondeo -> Ordinario, Despacho -> Extraordinario
  const baseConcepts = createDefaultPdaConcepts().map((c) => {
    if (c.id !== 'pda-harbor-master') return c;
    return {
      ...c,
      subItems: c.subItems.map((s) =>
        s.id === 'hm-arrival' || s.id === 'hm-clearance'
          ? { ...s, scheduleType: 'extraordinario' as const }
          : { ...s, scheduleType: 'ordinario' as const }
      ),
    };
  });

  const synced20k = applyLiveTariffsToConcepts(baseConcepts, tariffs, form20k, ports, []);
  const hm20k = synced20k.find((c) => c.id === 'pda-harbor-master')!;
  // Strictly 3 rows — no redundant hm-overtime row injected!
  assert.equal(hm20k.subItems.length, 3);
  assert.equal(hm20k.subItems.find((s) => s.id === 'hm-arrival')?.rate, 10393.0);
  assert.equal(hm20k.subItems.find((s) => s.id === 'hm-anchorage')?.rate, 5196.5);
  assert.equal(hm20k.subItems.find((s) => s.id === 'hm-clearance')?.rate, 10393.0);

  // Verify remarks reflect Extra-Ord clearly
  const cfg = createDefaultPdaWorkspaceConfig();
  const calc20k = calculatePda(form20k, synced20k, cfg.rubros);
  const hmComputed = calc20k.rubros[0].concepts.find((c) => c.concept.id === 'pda-harbor-master')!;
  assert.ok(hmComputed.remarks.includes('Arrival (Extra-Ord)'));
  assert.ok(hmComputed.remarks.includes('Anchorage'));
  assert.ok(hmComputed.remarks.includes('Clearance (Extra-Ord)'));

  // Change GRT to 35,000 -> selection preserved & updated to 25000-50000 TRB bracket
  const form35k = { ...form20k, grt: 35000 };
  const synced35k = applyLiveTariffsToConcepts(synced20k, tariffs, form35k, ports, []);
  const hm35k = synced35k.find((c) => c.id === 'pda-harbor-master')!;
  assert.equal(hm35k.subItems.find((s) => s.id === 'hm-arrival')?.rate, 12333.0);
  assert.equal(hm35k.subItems.find((s) => s.id === 'hm-anchorage')?.rate, 6166.5);
  assert.equal(hm35k.subItems.find((s) => s.id === 'hm-clearance')?.rate, 12333.0);
});

test('Standardized Crew Change base concepts compute exact tariffs, remarks, editable trip routes (ON/OFF local & foráneo), and hotel nights', async () => {
  const { calculatePda, createDefaultPdaFormData, createDefaultPdaWorkspaceConfig } = await import(
    './pdaEngine'
  );

  const cfg = createDefaultPdaWorkspaceConfig();
  const form = {
    ...createDefaultPdaFormData(19.5, 'coatzacoalcos'),
    crewOn: 1,
    crewOff: 2,
  };

  const res = calculatePda(form, cfg.defaultConcepts, cfg.rubros);
  const crew = res.rubros.find((r) => r.rubro.id === 'crew')!;
  const getC = (id: string) => crew.concepts.find((c) => c.concept.id === id)!;

  // 1. Crew Change (protocolo de embarque / desembarque) — ON & OFF ONLY
  const main = getC('pda-crew-main');
  assert.equal(main.concept.title, 'Crew Change (protocolo de embarque / desembarque)');
  assert.deepEqual(
    main.concept.subItems.map((s) => s.id),
    ['crew-on-signer', 'crew-off-signer']
  );
  assert.equal(main.totalUsd, 300); // 1*100 + 2*100

  // 2. Documents - ISSUE OKTB -> 1 ON * 130 = 130
  const oktb = getC('pda-crew-oktb');
  assert.equal(oktb.concept.title, 'Documents - ISSUE OKTB');
  assert.equal(oktb.totalUsd, 130);
  assert.equal(oktb.remarks, 'Based in OKTB for ( 01 ) ON signer / USD ( $ 130 ) per crew');

  // 3. Inmigration Crew Shore Pass -> 2 OFF * 59.6 = 119.2
  const sp = getC('pda-crew-shore-pass');
  assert.equal(sp.concept.title, 'Inmigration Crew Shore Pass');
  assert.equal(sp.totalUsd, 119.2);
  assert.equal(sp.remarks, 'Based in ( 02 ) OFF signer / USD ( $ 59.6 ) +-per crew');

  // 4. Transporte Local ON -> 100 * 1 ON * 2 trips = 200
  const trLocOn = getC('pda-crew-tr-local-on');
  assert.equal(trLocOn.totalUsd, 200);
  assert.equal(
    trLocOn.remarks,
    'USD ( $ 100 ) Per Crew per Trip (2) - Based in ( 01 ) ON signer ( hotel - immigration / immigration - vessel )'
  );

  // 5. Transporte Local OFF -> 100 * 2 OFF * 2 trips = 400 (reverse legs)
  const trLocOff = getC('pda-crew-tr-local-off');
  assert.equal(trLocOff.totalUsd, 400);
  assert.equal(
    trLocOff.remarks,
    'USD ( $ 100 ) Per Crew per Trip (2) - Based in ( 02 ) OFF signer ( vessel - immigration / immigration - hotel )'
  );

  // 6. Transporte Foráneo ON -> 120 * 1 ON * 1 trip = 120
  const trForOn = getC('pda-crew-tr-foraneo-on');
  assert.equal(trForOn.totalUsd, 120);
  assert.equal(
    trForOn.remarks,
    'USD ( $ 120 ) Per Crew per Trip (1) - Based in ( 01 ) ON signer ( Airport Minatitlan - Coatzacoalcos city )'
  );

  // 7. Transporte Foráneo OFF -> 120 * 2 OFF * 1 trip = 240
  const trForOff = getC('pda-crew-tr-foraneo-off');
  assert.equal(trForOff.totalUsd, 240);
  assert.equal(
    trForOff.remarks,
    'USD ( $ 120 ) Per Crew per Trip (1) - Based in ( 02 ) OFF signer ( Coatzacoalcos city - Airport Minatitlan )'
  );

  // 8 & 9. Adding a 3rd route to Local ON multiplies by 3 trips; Hotel nights & manual crew override work accurately
  const modifiedConcepts = cfg.defaultConcepts.map((c) => {
    if (c.id === 'pda-crew-tr-local-on') {
      return {
        ...c,
        subItems: [
          ...c.subItems,
          {
            id: 'tr-loc-on-3',
            label: 'vessel - clinic',
            labelEn: 'vessel - clinic',
            unitLabel: 'USD / ON-Signer / viaje',
            calcMode: 'crew_on' as const,
            rate: 100,
            qty: 0,
          },
        ],
      };
    }
    if (c.id === 'pda-crew-hotel-local') {
      return {
        ...c,
        subItems: c.subItems.map((s) => ({
          ...s,
          qty: 7,
          manualQtyOverride: true,
          nights: 1,
        })),
      };
    }
    if (c.id === 'pda-crew-hotel-cdmx') {
      return {
        ...c,
        subItems: c.subItems.map((s) => ({
          ...s,
          qty: 3,
          manualQtyOverride: true,
          nights: 2,
        })),
      };
    }
    return c;
  });

  const res2 = calculatePda(form, modifiedConcepts, cfg.rubros);
  const crew2 = res2.rubros.find((r) => r.rubro.id === 'crew')!;
  const trLocOn3 = crew2.concepts.find((c) => c.concept.id === 'pda-crew-tr-local-on')!;
  assert.equal(trLocOn3.totalUsd, 300); // 100 * 1 ON * 3 trips
  assert.equal(
    trLocOn3.remarks,
    'USD ( $ 100 ) Per Crew per Trip (3) - Based in ( 01 ) ON signer ( hotel - immigration / immigration - vessel / vessel - clinic )'
  );

  const htLocal = crew2.concepts.find((c) => c.concept.id === 'pda-crew-hotel-local')!;
  assert.equal(htLocal.totalUsd, 1260); // 180 * 7 crew * 1 night
  assert.equal(
    htLocal.remarks,
    'Based in 1 nigth + meals for ( 07 ) crew USD( $ 180 ) per day ( if any )'
  );

  const htCdmx = crew2.concepts.find((c) => c.concept.id === 'pda-crew-hotel-cdmx')!;
  assert.equal(htCdmx.totalUsd, 1740); // 290 * 3 crew * 2 nights
  assert.equal(
    htCdmx.remarks,
    'Based in 2 nights + meals for ( 03 ) crew USD( $ 290 ) per day ( if any )'
  );
});

test('PDA includes all 25 standardized Agency Charges concepts and 29 Husbandry Services concepts with exact formulas and Tarifario auto-linking', async () => {
  const {
    applyLiveTariffsToConcepts,
    calculatePda,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
  } = await import('./pdaEngine');

  const cfg = createDefaultPdaWorkspaceConfig();
  const agencyConcepts = cfg.defaultConcepts.filter((c) => c.rubroId === 'agency');
  const husbCatalogConcepts = cfg.defaultConcepts.filter(
    (c) => c.rubroId === 'husbandry' && c.id.startsWith('pda-husb-')
  );

  // Exact counts requested by user: 25 Agency concepts + 29 Husbandry catalog concepts
  assert.equal(agencyConcepts.length, 25);
  assert.equal(husbCatalogConcepts.length, 29);

  // Verify fixed vs pct_agency vs per_qty formulas on Agency
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-agency-fee')?.flatCalcMode, 'fixed');
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-agency-extra-event')?.flatCalcMode, 'pct_agency');
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-ag-documentation-fee')?.flatCalcMode, 'fixed');
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-ag-permitting-fee')?.flatCalcMode, 'fixed');
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-ag-container-handling-fee')?.flatCalcMode, 'per_qty');
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-ag-bunkering-fee')?.flatCalcMode, 'per_qty');
  assert.equal(agencyConcepts.find((c) => c.id === 'pda-ag-medical-attendance')?.flatCalcMode, 'per_qty');

  // Verify all 29 Husbandry concepts use per_qty (Tarifa x Servicio) and start inactive with rate 0
  for (const h of husbCatalogConcepts) {
    assert.equal(h.flatCalcMode, 'per_qty');
    assert.equal(h.active, false);
    assert.equal(h.flatRate, 0);
  }

  // Verify Tarifario sync populates both new Agency concepts and Husbandry concepts by code
  const tariffs: TariffRecord[] = [
    {
      id: 't-bunk',
      portId: null,
      terminalId: null,
      subterminalId: null,
      clsClientId: 'cls-direct',
      tariffCategory: 'cls',
      chapter: 'Husbandry Fee',
      code: '',
      optic: 'Bunkering Fee',
      description: 'Bunkering coordination',
      conceptEs: 'Bunkering Fee',
      conceptEn: 'Bunkering Fee',
      cargoService: 'Agenciamiento (Agency Fee)',
      unitBase: 'Por servicio',
      formulaExpr: 'TARIFA * CANTIDAD',
      conditionNote: '',
      currency: 'USD',
      rateAmount: 450,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: 'ISS',
      isPublic: true,
      updatedAt: '2026-01-01',
    },
    {
      id: 't-fw',
      portId: null,
      terminalId: null,
      subterminalId: null,
      clsClientId: 'cls-direct',
      tariffCategory: 'cls',
      chapter: 'Husbandry Services',
      code: '1005003',
      optic: 'Fresh Water',
      description: 'Suministro de agua potable',
      conceptEs: 'Agua potable',
      conceptEn: 'Fresh Water',
      cargoService: 'Husbandry Services',
      unitBase: 'Por servicio',
      formulaExpr: 'TARIFA * CANTIDAD',
      conditionNote: '',
      currency: 'USD',
      rateAmount: 320,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: 'ISS',
      isPublic: true,
      updatedAt: '2026-01-01',
    },
  ];

  const form = createDefaultPdaFormData(19.5, 'coatzacoalcos');
  const synced = applyLiveTariffsToConcepts(cfg.defaultConcepts, tariffs, form, [], []);
  assert.equal(synced.find((c) => c.id === 'pda-ag-bunkering-fee')?.flatRate, 450);
  assert.equal(synced.find((c) => c.id === 'pda-husb-1005003')?.flatRate, 320);

  // Activating Bunkering Fee (qty 2) and Fresh Water (qty 3) calculates exact totals
  const withActive = synced.map((c) => {
    if (c.id === 'pda-ag-bunkering-fee') return { ...c, active: true, flatQty: 2 };
    if (c.id === 'pda-husb-1005003') return { ...c, active: true, flatQty: 3 };
    return c;
  });
  const calc = calculatePda(form, withActive, cfg.rubros);
  const bunk = calc.rubros
    .find((r) => r.rubro.id === 'agency')
    ?.concepts.find((c) => c.concept.id === 'pda-ag-bunkering-fee');
  const fw = calc.rubros
    .find((r) => r.rubro.id === 'husbandry')
    ?.concepts.find((c) => c.concept.id === 'pda-husb-1005003');
  assert.equal(bunk?.totalUsd, 900); // 450 * 2
  assert.equal(fw?.totalUsd, 960); // 320 * 3
});

test('Official PDF titles and dynamic remarks match exact Port Charges, Crew Change, and Agency formatting rules', async () => {
  const { calculatePda, createDefaultPdaFormData, createDefaultPdaWorkspaceConfig } = await import(
    './pdaEngine'
  );
  const { buildOfficialPdaViewModel } = await import('./pdaPdfExporter');

  const cfg = createDefaultPdaWorkspaceConfig();
  const form = {
    ...createDefaultPdaFormData(19.5, 'coatzacoalcos'),
    crewOn: 8,
    crewOff: 8,
  };

  // Activate Husbandry Agency Fee and Crew Change Handling Agency Fee ($160)
  const conceptsAll = cfg.defaultConcepts.map((c) => {
    if (c.id === 'pda-ag-husbandry-agency-fee') {
      return { ...c, active: true, flatRate: 500 };
    }
    if (c.id === 'pda-ag-crew-change-handling') {
      return { ...c, active: true, flatRate: 160 };
    }
    return c;
  });

  const calcAll = calculatePda(form, conceptsAll, cfg.rubros);
  const vmAll = buildOfficialPdaViewModel({
    filename: 'PDA-TEST',
    portName: 'Coatzacoalcos',
    terminalName: '',
    form,
    calc: calcAll,
    pdfSettings: cfg.pdfSettings,
  });

  const findRow = (secId: string, id: string) =>
    vmAll.sections.find((s) => s.id === secId)?.rows.find((r) => r.id === id);

  // 1. Pilotage (both IN & OUT)
  assert.equal(
    findRow('port', 'pda-pilotage')?.remarks,
    'MXN ( 0.564 ) x (2) // Pilot IN / Pilot OUT'
  );

  // 2. Launch Services (no service number)
  assert.equal(findRow('port', 'pda-launch')?.concept, 'Launch Services');
  assert.equal(
    findRow('port', 'pda-launch')?.remarks,
    'General Launch Services ( Pilot / Authorities )'
  );

  // 3. Lines Services (both Mooring & Unmooring, no quantity)
  assert.equal(
    findRow('port', 'pda-lines')?.remarks,
    'GRT x MXN ( 1,180.9 ) x Mooring // Unmooring'
  );

  // 4. Health Dept / Fumigation Charge (not Certificate)
  assert.equal(findRow('port', 'pda-sanitation')?.concept, 'Health Dept / Fumigation Charge');
  assert.equal(
    findRow('port', 'pda-sanitation')?.remarks,
    'As per Health Department is mandatory'
  );

  // 5. Other Port Cost (no quantity)
  assert.equal(
    findRow('port', 'pda-other-port')?.remarks,
    'Notices & Transport of Authorities'
  );

  // 6. Documentation Customs (both IN & OUT)
  assert.equal(
    findRow('port', 'pda-customs')?.remarks,
    'MXN ( 2,392.5 ) x (2) IN//OUT Electronic Cargo Manifest Transmission to Custom'
  );

  // 7. Crew Change first concept -> Protocol Embark / Disembark
  assert.equal(findRow('crew', 'pda-crew-main')?.concept, 'Protocol Embark / Disembark');
  assert.equal(
    findRow('crew', 'pda-crew-main')?.remarks,
    'USD ( $ 100 ) x ( 16 ) crew member protocol'
  );

  // 8. Agency -> Husbandry Agency Fee & Crew Change Handling Agency Fee
  assert.equal(findRow('agency', 'pda-ag-husbandry-agency-fee')?.remarks, 'Husbandry Services');
  const ccHandlingRow = findRow('agency', 'pda-ag-crew-change-handling');
  assert.equal(
    ccHandlingRow?.remarks,
    'USD ( $ 160 ) per crew ( 08 ) ON signer / ( 08 ) OFF signer'
  );
  assert.equal(ccHandlingRow?.amountUsd, 2560); // 160 * (8 + 8)

  // Verify single-direction variations (only IN for Pilotage, only Unmooring for Lines, only OUT for Customs, only ON for Crew Handling)
  const singleDirConcepts = conceptsAll.map((c) => {
    if (c.id === 'pda-pilotage') {
      return {
        ...c,
        subItems: c.subItems.map((s) => (s.id === 'pilot-out' ? { ...s, qty: 0 } : s)),
      };
    }
    if (c.id === 'pda-lines') {
      return {
        ...c,
        subItems: c.subItems.map((s) => (s.id === 'lines-in' ? { ...s, qty: 0 } : s)),
      };
    }
    if (c.id === 'pda-customs') {
      return {
        ...c,
        subItems: c.subItems.map((s) => (s.id === 'cus-arrival' ? { ...s, qty: 0 } : s)),
      };
    }
    return c;
  });

  const singleDirForm = { ...form, crewOn: 5, crewOff: 0 };
  const calcSingle = calculatePda(singleDirForm, singleDirConcepts, cfg.rubros);
  const vmSingle = buildOfficialPdaViewModel({
    filename: 'PDA-TEST-SINGLE',
    portName: 'Coatzacoalcos',
    terminalName: '',
    form: singleDirForm,
    calc: calcSingle,
    pdfSettings: cfg.pdfSettings,
  });

  const findSingle = (secId: string, id: string) =>
    vmSingle.sections.find((s) => s.id === secId)?.rows.find((r) => r.id === id);

  assert.equal(findSingle('port', 'pda-pilotage')?.remarks, 'MXN ( 0.564 ) x (1) // Pilot IN');
  assert.equal(findSingle('port', 'pda-lines')?.remarks, 'GRT x MXN ( 1,180.91 ) x Unmooring');
  assert.equal(
    findSingle('port', 'pda-customs')?.remarks,
    'MXN ( 2,392.49 ) x (1) OUT Electronic Cargo Manifest Transmission to Custom'
  );
  assert.equal(
    findSingle('agency', 'pda-ag-crew-change-handling')?.remarks,
    'USD ( $ 160 ) per crew ( 05 ) ON signer'
  );
  assert.equal(findSingle('agency', 'pda-ag-crew-change-handling')?.amountUsd, 800); // 160 * 5
});

test('Cloud RBAC access link helpers enforce safe email IDs, URL sanitization, and Public/User/Admin link routing', async () => {
  const {
    buildMailtoShareUrl,
    buildPortalShareLinks,
    emailToAccessDocId,
    isValidAccessEmail,
    resolveRequestedViewFromSearch,
    sanitizeShareBaseUrl,
  } = await import('./accessLinks.ts');

  // 1) Bijective doc IDs strictly match Firestore rules isValidId() regex ^[a-zA-Z0-9_\-]+$
  const docId = emailToAccessDocId('Rafael.Dominguez+ops@ISS-Shipping.com');
  assert.equal(docId, 'rafael__dot__dominguez__plus__ops__at__iss-shipping__dot__com');
  assert.match(docId, /^[a-zA-Z0-9_\-]+$/);
  assert.equal(isValidAccessEmail('Dskoobar@gmail.com'), true);
  assert.equal(isValidAccessEmail('not-an-email'), false);
  assert.equal(isValidAccessEmail('bad%char@example.com'), false);

  // 2) URL sanitization blocks javascript:/data: schemes and normalizes trailing slash
  assert.equal(sanitizeShareBaseUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeShareBaseUrl('data:text/html,<h1>x</h1>'), '');
  assert.equal(
    sanitizeShareBaseUrl('https://dskoobar-spec.github.io/Iss-Tarifas'),
    'https://dskoobar-spec.github.io/Iss-Tarifas/'
  );

  // 3) Share links generate exact Public, User, Admin, and personalized User invite URLs
  const links = buildPortalShareLinks(
    'https://dskoobar-spec.github.io/Iss-Tarifas/',
    'Ana.Ahuet@iss-shipping.com'
  );
  assert.equal(links.publicUrl, 'https://dskoobar-spec.github.io/Iss-Tarifas/?view=public');
  assert.equal(links.userUrl, 'https://dskoobar-spec.github.io/Iss-Tarifas/?view=user');
  assert.equal(links.adminUrl, 'https://dskoobar-spec.github.io/Iss-Tarifas/?view=admin');
  assert.equal(
    links.personalUserUrl,
    'https://dskoobar-spec.github.io/Iss-Tarifas/?view=user&invite=ana.ahuet%40iss-shipping.com'
  );

  // 4) Query parser resolves English and Spanish view parameters and validates invite emails
  assert.deepEqual(resolveRequestedViewFromSearch('?view=public'), {
    requestedView: 'public',
    inviteEmail: null,
  });
  assert.deepEqual(
    resolveRequestedViewFromSearch('?view=user&invite=Ana.Ahuet@iss-shipping.com'),
    {
      requestedView: 'user',
      inviteEmail: 'ana.ahuet@iss-shipping.com',
    }
  );
  assert.deepEqual(resolveRequestedViewFromSearch('?vista=administrador&invite=invalid'), {
    requestedView: 'admin',
    inviteEmail: null,
  });

  // 5) Mailto share link encodes recipient, subject, and body safely
  const mailto = buildMailtoShareUrl({
    to: 'Ana.Ahuet@iss-shipping.com',
    subject: 'Acceso Portal ISS',
    body: links.personalUserUrl || links.userUrl,
  });
  assert.ok(mailto.startsWith('mailto:ana.ahuet@iss-shipping.com?subject='));
});

test('CLS multi-client parsing preserves distinct clsName clients without cross-client chapter leakage and skips blank template rows', async () => {
  const { parseTabRows } = await import('./googleSheetsClient.ts');
  const { buildTipoDirectoryGroups } = await import('./serviceDirectory.ts');

  const clsSheetRows = [
    ['PUERTO', 'TERMINAL', 'CLS', 'CONCEPTO PRINCIPAL', 'Code', 'Optic', 'RUBRO / RANGO / CONDICION', 'TARIFA USD'],
    ['Todos', 'Todas', 'Cassiopeia', 'Agenciamiento', '4001001', 'Agency Fee', 'Tarifa fija', '1300'],
    ['Todos', 'Todas', 'Cassiopeia', 'OKTB', '1010012', 'Issue _ OKTB', 'Tarifa fija', '50'],
    ['Todos', 'Todas', 'scorpio management', 'Transporte', '1010002', 'Crew Shore Transportation', 'Tarifa fija', '120'],
    ['Todos', 'Todas', 'OSM Thome Ship Management', '', '4001012', 'Husbandry Agency Fee', 'Tarifa fija', '650'],
    ['Todos', 'Todas', 'OSM Thome Ship Management', '', '4001007', 'Crew Change Handling Agency Fee', 'Tarifa fija', '160'],
    // Trailing blank template rows with only Todas / generic dropdown should be skipped
    ['Todos', 'Todas', '', '', '', '', 'Tarifa fija', ''],
    ['Todos', 'Todas', '', '', '', '', '', ''],
  ];

  const parsedCls = parseTabRows('CLS', clsSheetRows, 'cls_tariffs');
  assert.equal(parsedCls.parsedRows.length, 5);
  assert.deepEqual(
    parsedCls.parsedRows.map((r) => r.clsName),
    [
      'Cassiopeia',
      'Cassiopeia',
      'scorpio management',
      'OSM Thome Ship Management',
      'OSM Thome Ship Management',
    ]
  );
  // OSM Thome Ship Management must NOT inherit "Transporte" from scorpio management
  assert.equal(parsedCls.parsedRows[3].chapter, 'Agenciamiento');
  assert.equal(parsedCls.parsedRows[3].conceptEs, 'Husbandry Agency Fee');
  assert.equal(parsedCls.parsedRows[4].chapter, 'Agenciamiento');
  assert.equal(parsedCls.parsedRows[4].conceptEs, 'Crew Change Handling Agency Fee');

  // Crew Change sheet with Tipo column + trailing template rows containing only "Tarifa Fija"
  const crewRowsWithTrailingTemplates = [
    ['TIPO', 'Code', 'Optic', 'Descripcion', 'RUBRO', 'TARIFA USD', 'UNIDAD'],
    ['Transporte Local', '1010002', 'Crew Shore Transportation', 'Traslado local', 'Tariff x c/destino', '100', 'Por tripulante'],
    ['Transporte Foraneo', '1010002', 'Crew Shore Transportation', 'Traslado foráneo', 'Tariff x c/destino', '120', 'Por tripulante'],
    ['Issue _ OKTB', '1010012', 'Issue _ OKTB', 'Emisión OKTB', 'Tariff x c/documento', '130', 'Por tripulante'],
    ['', '', '', '', 'Tarifa Fija', '', 'Por servicio'],
    ['', '', '', '', 'Tariff x Servicio', '', 'Por servicio'],
  ];

  const parsedCrew = parseTabRows('Crew Change', crewRowsWithTrailingTemplates, 'crew_change');
  assert.equal(parsedCrew.parsedRows.length, 3);
  const groups = buildTipoDirectoryGroups(
    parsedCrew.parsedRows.map((r, i) => ({
      id: `t-${i}`,
      portId: null,
      portName: null,
      terminalId: null,
      terminalName: null,
      subterminalId: null,
      subterminalName: null,
      clsClientId: 'cls-direct',
      clsClientName: 'Directo',
      tariffCategory: 'cls',
      chapter: r.chapter,
      code: r.code,
      optic: r.optic,
      description: r.description,
      conceptEs: r.conceptEs,
      conceptEn: r.conceptEn,
      cargoService: 'Crew Change Services',
      unitBase: r.unitBase,
      formulaExpr: r.formulaExpr,
      conditionNote: r.conditionNote,
      currency: r.currency,
      rateAmount: r.rateAmount,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: r.operatorRef,
      isPublic: true,
      updatedAt: '2026-01-01',
    }))
  );
  assert.equal(groups.length, 3);
  assert.deepEqual(
    groups.map((g) => g.title),
    ['Transporte Local', 'Transporte Foraneo', 'Issue _ OKTB']
  );
});

test('Cloud catalog Firestore payload builders enforce blueprint maxLength, safe image URLs, sanitized IDs, and numeric bounds', async () => {
  const {
    buildCatalogMetaPayload,
    buildTariffPayload,
    sanitizeCloudId,
  } = await import('./firebaseCatalog.ts');

  // 1) sanitizeCloudId strips accents/spaces/special chars and respects <= 128 chars
  assert.equal(sanitizeCloudId('Coatzacoalcos / Terminal #1 (Élite)'), 'Coatzacoalcos-Terminal-1-Elite');
  assert.equal(sanitizeCloudId('   ', 'tar'), 'tar_1');
  assert.ok(sanitizeCloudId('a'.repeat(200), 'tar').length <= 128);

  // 2) buildCatalogMetaPayload strips huge base64 data: URLs back to safe defaults and clamps numbers
  const meta = buildCatalogMetaPayload(
    {
      brandName: 'B'.repeat(250),
      eyebrowText: 'Eyebrow',
      heroTitle: 'Title',
      heroHighlight: 'Highlight',
      heroSubtitle: 'Sub'.repeat(250),
      heroImageUrl: 'data:image/jpeg;base64,' + 'A'.repeat(2000),
      logoImageUrl: 'data:image/png;base64,' + 'B'.repeat(2000),
      logoOpacity: 5.5,
      defaultRoe: -10,
      footerText: 'Footer',
      sheetsBridgeUrl: 'https://script.google.com/macros/s/test/exec',
      sheetsSpreadsheetUrl: 'https://docs.google.com/spreadsheets/d/abc123/edit',
      lastSyncAt: '2026-12-14T13:00:00.000Z',
    },
    3.9,
    'adminUid123'
  );
  assert.equal((meta.brandName as string).length, 160);
  assert.equal((meta.heroSubtitle as string).length, 500);
  assert.equal(meta.heroImageUrl, '/assets/hero_maritime_terminal.jpg');
  assert.equal(meta.logoImageUrl, '/assets/inchcape_logo.png');
  assert.equal(meta.logoOpacity, 1);
  assert.equal(meta.defaultRoe, 0.01);
  assert.equal(meta.catalogVersion, 3);
  assert.equal(meta.visibility, 'public');
  assert.equal(meta.updatedByUid, 'adminUid123');

  // 3) buildTariffPayload clips strings, normalizes NaN rateAmount to null, and preserves strict schema keys
  const built = buildTariffPayload(
    {
      id: 'tar/coatza 01!',
      portId: 'Coatzacoalcos MX',
      terminalId: null,
      subterminalId: null,
      clsClientId: 'cls-cassiopeia',
      tariffCategory: 'cls',
      chapter: 'C'.repeat(300),
      code: '1010002',
      optic: 'Optic',
      description: 'D'.repeat(1500),
      conceptEs: 'Concepto ES',
      conceptEn: '',
      cargoService: 'Crew Change Services',
      unitBase: 'Por tripulante',
      formulaExpr: 'tarifa',
      conditionNote: 'N'.repeat(900),
      currency: 'USD',
      rateAmount: Number.NaN,
      effectiveDate: '2026-01-01',
      validUntil: null,
      operatorRef: 'ISS',
      isPublic: false,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    'adminUid123'
  );
  assert.equal(built.id, 'tar-coatza-01');
  assert.equal(built.data.portId, 'Coatzacoalcos-MX');
  assert.equal((built.data.chapter as string).length, 200);
  assert.equal((built.data.description as string).length, 1000);
  assert.equal((built.data.conditionNote as string).length, 600);
  assert.equal(built.data.conceptEn, 'Concepto ES');
  assert.equal(built.data.rateAmount, null);
  assert.equal(built.data.isPublic, false);
});

test('PDA independent rubro checkboxes exclude disabled sections from totals & PDF while preserving inner concept selections, and Drive Excel helpers parse file IDs & MIME types', async () => {
  const {
    calculatePda,
    createDefaultPdaFormData,
    createDefaultPdaWorkspaceConfig,
  } = await import('./pdaEngine.ts');
  const { buildOfficialPdaViewModel } = await import('./pdaPdfExporter.ts');
  const { extractSpreadsheetId, isDriveExcelMime } = await import('./googleSheetsClient.ts');

  const cfg = createDefaultPdaWorkspaceConfig();
  const baseForm = createDefaultPdaFormData(19.5, 'coatzacoalcos');
  const allEnabledForm = {
    ...baseForm,
    crewOn: 3,
    crewOff: 2,
    inspectors: 1,
    enabledRubros: { port: true, crew: true, husbandry: true, agency: true },
  };

  const fullCalc = calculatePda(allEnabledForm, cfg.defaultConcepts, cfg.rubros);
  const fullPort = fullCalc.rubros.find((r) => r.rubro.id === 'port')!;
  const fullAgency = fullCalc.rubros.find((r) => r.rubro.id === 'agency')!;
  assert.equal(fullPort.enabled, true);
  assert.ok(fullPort.subtotalUsd > 0);
  assert.ok(fullAgency.subtotalUsd > 0);

  // Disable Port Charges & Husbandry independently — inner concept.active flags must remain untouched!
  const portDisabledForm = {
    ...allEnabledForm,
    enabledRubros: { port: false, crew: true, husbandry: false, agency: true },
  };
  const partialCalc = calculatePda(portDisabledForm, cfg.defaultConcepts, cfg.rubros);
  const disabledPort = partialCalc.rubros.find((r) => r.rubro.id === 'port')!;
  const disabledHusb = partialCalc.rubros.find((r) => r.rubro.id === 'husbandry')!;
  const keptAgency = partialCalc.rubros.find((r) => r.rubro.id === 'agency')!;

  assert.equal(disabledPort.enabled, false);
  assert.equal(disabledPort.subtotalUsd, 0);
  assert.equal(disabledPort.subtotalMxn, 0);
  assert.equal(disabledHusb.enabled, false);
  assert.equal(disabledHusb.subtotalUsd, 0);
  assert.equal(keptAgency.enabled, true);
  assert.equal(keptAgency.subtotalUsd, fullAgency.subtotalUsd);
  assert.ok(partialCalc.grandTotalUsd < fullCalc.grandTotalUsd);
  // Inner concept checkboxes inside disabled Port Charges were NOT mutated
  assert.ok(disabledPort.concepts.some((c) => c.concept.active));

  // Official PDF ViewModel must completely omit disabled rubros
  const vm = buildOfficialPdaViewModel({
    filename: 'PDA-COA-TEST',
    portName: 'Coatzacoalcos',
    terminalName: '',
    form: portDisabledForm,
    calc: partialCalc,
    pdfSettings: cfg.pdfSettings,
  });
  assert.equal(
    vm.sections.some((s) => s.id === 'port' || s.id === 'husbandry'),
    false
  );
  assert.equal(
    vm.sections.some((s) => s.id === 'agency'),
    true
  );

  // Re-enabling Port Charges restores its exact previous subtotal automatically
  const reEnabledCalc = calculatePda(allEnabledForm, cfg.defaultConcepts, cfg.rubros);
  assert.equal(
    reEnabledCalc.rubros.find((r) => r.rubro.id === 'port')!.subtotalUsd,
    fullPort.subtotalUsd
  );

  // Drive Excel & Google Sheets ID extraction + MIME detection
  assert.equal(
    extractSpreadsheetId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz'
  );
  assert.equal(
    extractSpreadsheetId('https://drive.google.com/open?id=1ZyXwVuTsRqPoNmLkJiHgFeDcBa'),
    '1ZyXwVuTsRqPoNmLkJiHgFeDcBa'
  );
  assert.equal(
    extractSpreadsheetId('https://docs.google.com/spreadsheets/d/1SheetIdExample123456789/edit#gid=0'),
    '1SheetIdExample123456789'
  );
  assert.equal(
    isDriveExcelMime(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Tarifario_ISS.xlsx'
    ),
    true
  );
  assert.equal(isDriveExcelMime('application/vnd.google-apps.spreadsheet', 'Tarifario'), false);
});



