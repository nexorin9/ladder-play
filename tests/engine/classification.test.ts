import { describe, it, expect } from 'vitest';
import { AntimicrobialTier, DoctorLevel } from '../../src/shared/types.js';
import {
  getDrugTier,
  canPrescribe,
  canPrescribeWithConsultation,
  getDrugsByTier,
  isSpecialUse,
  canPrescribeInOutpatient,
  isBypassAllowed,
  getPrescribableDrugs,
  getDrugById,
  searchDrugs,
} from '../../src/engine/classification.js';

// ===== getDrugTier =====

describe('getDrugTier', () => {
  it('应返回非限制使用级药品的分级', () => {
    expect(getDrugTier('penicillin-g')).toBe(AntimicrobialTier.NonRestricted);
    expect(getDrugTier('cefazolin')).toBe(AntimicrobialTier.NonRestricted);
    expect(getDrugTier('azithromycin')).toBe(AntimicrobialTier.NonRestricted);
    expect(getDrugTier('levofloxacin')).toBe(AntimicrobialTier.NonRestricted);
  });

  it('应返回限制使用级药品的分级', () => {
    expect(getDrugTier('ceftriaxone')).toBe(AntimicrobialTier.Restricted);
    expect(getDrugTier('piperacillin-tazobactam')).toBe(AntimicrobialTier.Restricted);
    expect(getDrugTier('amikacin')).toBe(AntimicrobialTier.Restricted);
  });

  it('应返回特殊使用级药品的分级', () => {
    expect(getDrugTier('meropenem')).toBe(AntimicrobialTier.SpecialUse);
    expect(getDrugTier('vancomycin')).toBe(AntimicrobialTier.SpecialUse);
    expect(getDrugTier('linezolid')).toBe(AntimicrobialTier.SpecialUse);
  });

  it('对不存在的药品应返回 undefined', () => {
    expect(getDrugTier('nonexistent-drug')).toBeUndefined();
  });
});

// ===== canPrescribe =====

describe('canPrescribe', () => {
  describe('住院医师（Junior）', () => {
    it('可开具非限制使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Junior, AntimicrobialTier.NonRestricted)).toBe(true);
    });

    it('不可开具限制使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Junior, AntimicrobialTier.Restricted)).toBe(false);
    });

    it('不可开具特殊使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Junior, AntimicrobialTier.SpecialUse)).toBe(false);
    });
  });

  describe('主治医师（Intermediate）', () => {
    it('可开具非限制使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Intermediate, AntimicrobialTier.NonRestricted)).toBe(true);
    });

    it('可开具限制使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Intermediate, AntimicrobialTier.Restricted)).toBe(true);
    });

    it('不可开具特殊使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Intermediate, AntimicrobialTier.SpecialUse)).toBe(false);
    });
  });

  describe('主任/副主任医师（Senior）', () => {
    it('可开具非限制使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Senior, AntimicrobialTier.NonRestricted)).toBe(true);
    });

    it('可开具限制使用级药品', () => {
      expect(canPrescribe(DoctorLevel.Senior, AntimicrobialTier.Restricted)).toBe(true);
    });

    it('可开具特殊使用级药品（会诊路径由另一函数处理）', () => {
      expect(canPrescribe(DoctorLevel.Senior, AntimicrobialTier.SpecialUse)).toBe(true);
    });
  });
});

// ===== canPrescribeWithConsultation =====

describe('canPrescribeWithConsultation', () => {
  it('住院医师即使有会诊也不能开特殊使用级', () => {
    expect(
      canPrescribeWithConsultation(DoctorLevel.Junior, AntimicrobialTier.SpecialUse, true),
    ).toBe(false);
  });

  it('主治医师即使有会诊也不能开特殊使用级', () => {
    expect(
      canPrescribeWithConsultation(DoctorLevel.Intermediate, AntimicrobialTier.SpecialUse, true),
    ).toBe(false);
  });

  it('高级职称无会诊时不能开特殊使用级', () => {
    expect(
      canPrescribeWithConsultation(DoctorLevel.Senior, AntimicrobialTier.SpecialUse, false),
    ).toBe(false);
  });

  it('高级职称有会诊时可开特殊使用级', () => {
    expect(
      canPrescribeWithConsultation(DoctorLevel.Senior, AntimicrobialTier.SpecialUse, true),
    ).toBe(true);
  });

  it('非特殊使用级时不受会诊限制', () => {
    expect(
      canPrescribeWithConsultation(DoctorLevel.Senior, AntimicrobialTier.NonRestricted, false),
    ).toBe(true);
    expect(
      canPrescribeWithConsultation(DoctorLevel.Senior, AntimicrobialTier.Restricted, false),
    ).toBe(true);
  });
});

// ===== getDrugsByTier =====

describe('getDrugsByTier', () => {
  it('应返回非限制使用级的全部药品（18种）', () => {
    const drugs = getDrugsByTier(AntimicrobialTier.NonRestricted);
    expect(drugs.length).toBeGreaterThanOrEqual(15);
    drugs.forEach((d) => {
      expect(d.tier).toBe(AntimicrobialTier.NonRestricted);
    });
  });

  it('应返回限制使用级的全部药品（11种）', () => {
    const drugs = getDrugsByTier(AntimicrobialTier.Restricted);
    expect(drugs.length).toBeGreaterThanOrEqual(10);
    drugs.forEach((d) => {
      expect(d.tier).toBe(AntimicrobialTier.Restricted);
    });
  });

  it('应返回特殊使用级的全部药品（12种）', () => {
    const drugs = getDrugsByTier(AntimicrobialTier.SpecialUse);
    expect(drugs.length).toBeGreaterThanOrEqual(10);
    drugs.forEach((d) => {
      expect(d.tier).toBe(AntimicrobialTier.SpecialUse);
    });
  });

  it('总和应等于药品数据库总数', () => {
    const allCount =
      getDrugsByTier(AntimicrobialTier.NonRestricted).length +
      getDrugsByTier(AntimicrobialTier.Restricted).length +
      getDrugsByTier(AntimicrobialTier.SpecialUse).length;
    expect(allCount).toBe(41);
  });
});

// ===== isSpecialUse =====

describe('isSpecialUse', () => {
  it('碳青霉烯类应判定为特殊使用级', () => {
    expect(isSpecialUse('meropenem')).toBe(true);
    expect(isSpecialUse('imipenem-cilastatin')).toBe(true);
  });

  it('万古霉素应判定为特殊使用级', () => {
    expect(isSpecialUse('vancomycin')).toBe(true);
  });

  it('非特殊使用级应返回 false', () => {
    expect(isSpecialUse('penicillin-g')).toBe(false);
    expect(isSpecialUse('ceftriaxone')).toBe(false);
  });

  it('不存在的药品应返回 false', () => {
    expect(isSpecialUse('nonexistent')).toBe(false);
  });
});

// ===== canPrescribeInOutpatient =====

describe('canPrescribeInOutpatient', () => {
  it('特殊使用级禁止门诊使用', () => {
    expect(canPrescribeInOutpatient('meropenem')).toBe(false);
    expect(canPrescribeInOutpatient('vancomycin')).toBe(false);
  });

  it('门诊允许的非限制级药品应允许', () => {
    expect(canPrescribeInOutpatient('penicillin-g')).toBe(true);
    expect(canPrescribeInOutpatient('amoxicillin')).toBe(true);
  });

  it('门诊不允许的非限制级药品应拒绝（如庆大霉素）', () => {
    expect(canPrescribeInOutpatient('gentamicin')).toBe(false);
  });

  it('门诊不允许的限制级药品应拒绝（如头孢他啶、哌拉西林/他唑巴坦）', () => {
    expect(canPrescribeInOutpatient('ceftazidime')).toBe(false);
    expect(canPrescribeInOutpatient('piperacillin-tazobactam')).toBe(false);
  });

  it('门诊允许的限制级药品应允许（如头孢曲松、莫西沙星）', () => {
    expect(canPrescribeInOutpatient('ceftriaxone')).toBe(true);
    expect(canPrescribeInOutpatient('moxifloxacin')).toBe(true);
  });

  it('不存在的药品应返回 false', () => {
    expect(canPrescribeInOutpatient('nonexistent')).toBe(false);
  });
});

// ===== isBypassAllowed =====

describe('isBypassAllowed', () => {
  describe('非紧急情况', () => {
    it('住院医师不能越级开具限制级药品', () => {
      expect(
        isBypassAllowed(DoctorLevel.Junior, AntimicrobialTier.Restricted, false),
      ).toBe(false);
    });

    it('主治医师不能越级开具特殊使用级药品', () => {
      expect(
        isBypassAllowed(DoctorLevel.Intermediate, AntimicrobialTier.SpecialUse, false),
      ).toBe(false);
    });
  });

  describe('紧急情况', () => {
    it('住院医师可越一级使用限制级药品', () => {
      expect(
        isBypassAllowed(DoctorLevel.Junior, AntimicrobialTier.Restricted, true),
      ).toBe(true);
    });

    it('住院医师不可越两级使用特殊使用级药品', () => {
      expect(
        isBypassAllowed(DoctorLevel.Junior, AntimicrobialTier.SpecialUse, true),
      ).toBe(false);
    });

    it('主治医师可越一级使用特殊使用级药品', () => {
      expect(
        isBypassAllowed(DoctorLevel.Intermediate, AntimicrobialTier.SpecialUse, true),
      ).toBe(true);
    });

    it('高级职称不涉及越级（本身就有权限）', () => {
      expect(
        isBypassAllowed(DoctorLevel.Senior, AntimicrobialTier.Restricted, true),
      ).toBe(false);
      expect(
        isBypassAllowed(DoctorLevel.Senior, AntimicrobialTier.SpecialUse, true),
      ).toBe(false);
    });

    it('本级别就能开的药品不需要越级', () => {
      expect(
        isBypassAllowed(DoctorLevel.Junior, AntimicrobialTier.NonRestricted, true),
      ).toBe(false);
    });
  });
});

// ===== getPrescribableDrugs =====

describe('getPrescribableDrugs', () => {
  it('住院医师只能获取非限制使用级药品', () => {
    const drugs = getPrescribableDrugs(DoctorLevel.Junior);
    expect(drugs.length).toBeGreaterThan(0);
    drugs.forEach((d) => {
      expect(d.tier).toBe(AntimicrobialTier.NonRestricted);
    });
  });

  it('主治医师可获取非限制和限制级药品', () => {
    const drugs = getPrescribableDrugs(DoctorLevel.Intermediate);
    expect(drugs.length).toBeGreaterThan(0);
    drugs.forEach((d) => {
      expect(d.tier).not.toBe(AntimicrobialTier.SpecialUse);
    });
  });

  it('高级职称可获取所有级别药品', () => {
    const drugs = getPrescribableDrugs(DoctorLevel.Senior);
    expect(drugs.length).toBe(41);
  });
});

// ===== getDrugById =====

describe('getDrugById', () => {
  it('应返回存在的药品', () => {
    const drug = getDrugById('meropenem');
    expect(drug).toBeDefined();
    expect(drug!.name).toBe('美罗培南');
    expect(drug!.tier).toBe(AntimicrobialTier.SpecialUse);
  });

  it('不存在的药品应返回 undefined', () => {
    expect(getDrugById('nonexistent')).toBeUndefined();
  });
});

// ===== searchDrugs =====

describe('searchDrugs', () => {
  it('按中文名搜索', () => {
    const results = searchDrugs('头孢');
    expect(results.length).toBeGreaterThanOrEqual(8);
  });

  it('按英文名搜索', () => {
    const results = searchDrugs('Cef');
    expect(results.length).toBeGreaterThanOrEqual(8);
  });

  it('按药品 ID 搜索', () => {
    const results = searchDrugs('vanco');
    expect(results.length).toBeGreaterThanOrEqual(1);
  });

  it('不存在的药品返回空数组', () => {
    const results = searchDrugs('zzzzzxxxxx');
    expect(results.length).toBe(0);
  });

  it('搜索不区分大小写', () => {
    const upper = searchDrugs('CEF');
    const lower = searchDrugs('cef');
    expect(upper.length).toBe(lower.length);
    expect(upper.length).toBeGreaterThan(0);
  });
});
