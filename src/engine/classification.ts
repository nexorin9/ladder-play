import {
  AntimicrobialTier,
  DoctorLevel,
  Drug,
} from '../shared/types.js';
import { DRUG_DATABASE } from '../shared/constants.js';

/**
 * 抗菌药物三级分类规则引擎
 *
 * 依据《抗菌药物临床应用管理办法》及国内医院实务：
 * - 非限制使用级（NonRestricted）：住院医师及以上可开具
 * - 限制使用级（Restricted）：主治医师及以上可开具
 * - 特殊使用级（SpecialUse）：副主任/主任医师 + 会诊后可开具
 * - 紧急情况下可越级使用，但限1天用量，24小时内补办手续
 */

const drugMap = new Map<string, Drug>(DRUG_DATABASE.map((d) => [d.id, d]));

/**
 * 根据药品 ID 获取其所属分级
 */
export function getDrugTier(drugId: string): AntimicrobialTier | undefined {
  return drugMap.get(drugId)?.tier;
}

/**
 * 根据医生级别判断是否能开具指定级别的药品
 *
 * 规则：
 * - Junior（住院医师）→ 非限制使用级
 * - Intermediate（主治医师）→ 非限制使用级 + 限制使用级
 * - Senior（主任/副主任医师）→ 全部三级
 *
 * 特殊使用级还需会诊审批（由 canPrescribeWithConsultation 处理）
 */
export function canPrescribe(
  doctorLevel: DoctorLevel,
  drugTier: AntimicrobialTier,
): boolean {
  switch (doctorLevel) {
    case DoctorLevel.Junior:
      return drugTier === AntimicrobialTier.NonRestricted;
    case DoctorLevel.Intermediate:
      return (
        drugTier === AntimicrobialTier.NonRestricted ||
        drugTier === AntimicrobialTier.Restricted
      );
    case DoctorLevel.Senior:
      return true; // 高级职称可开全部级别，但特殊使用级需会诊
  }
}

/**
 * 检查高级职称医生能否通过会诊获得特殊使用级处方权
 *
 * 规则：高级职称医生在有会诊记录或抗感染专家会诊意见时，
 * 方可开具特殊使用级药品
 */
export function canPrescribeWithConsultation(
  doctorLevel: DoctorLevel,
  drugTier: AntimicrobialTier,
  hasConsultation: boolean,
): boolean {
  if (doctorLevel !== DoctorLevel.Senior) {
    return false; // 仅高级职称可启动会诊路径
  }
  if (drugTier !== AntimicrobialTier.SpecialUse) {
    return true; // 非特殊使用级不需要会诊
  }
  return hasConsultation;
}

/**
 * 获取指定分级的所有药品
 */
export function getDrugsByTier(tier: AntimicrobialTier): Drug[] {
  return DRUG_DATABASE.filter((d) => d.tier === tier);
}

/**
 * 判断药品是否为特殊使用级
 */
export function isSpecialUse(drugId: string): boolean {
  const tier = getDrugTier(drugId);
  return tier === AntimicrobialTier.SpecialUse;
}

/**
 * 判断药品是否允许在门诊使用
 *
 * 规则：特殊使用级药品禁止在门诊使用；
 * 部分限制/非限制级药品也因安全原因限住院使用（由药品数据中的 outpatientAllowed 决定）
 */
export function canPrescribeInOutpatient(drugId: string): boolean {
  const drug = drugMap.get(drugId);
  if (!drug) return false;

  // 特殊使用级禁止门诊使用（法规强制）
  if (drug.tier === AntimicrobialTier.SpecialUse) return false;

  // 根据药品数据的 outpatientAllowed 字段判定
  return drug.outpatientAllowed;
}

/**
 * 判断是否允许越级使用
 *
 * 规则：紧急情况下，医生可以越级使用高一级别的抗菌药物，
 * 但必须满足：
 * - 确实存在紧急情况（如严重感染、脓毒症）
 * - 仅限1天用量
 * - 需在24小时内补办越级使用手续
 * - 越级只能升一级（非限制→限制，或限制→特殊使用），不能跨级
 */
export function isBypassAllowed(
  doctorLevel: DoctorLevel,
  drugTier: AntimicrobialTier,
  emergency: boolean,
): boolean {
  if (!emergency) return false;

  const canNormally = canPrescribe(doctorLevel, drugTier);
  if (canNormally) return false; // 本身就能开，不需要越级

  // 检查是否只能越一级
  switch (doctorLevel) {
    case DoctorLevel.Junior:
      // 住院医师可越级使用限制级（非限制→限制）
      return drugTier === AntimicrobialTier.Restricted;
    case DoctorLevel.Intermediate:
      // 主治医师可越级使用特殊使用级（限制→特殊使用）
      return drugTier === AntimicrobialTier.SpecialUse;
    default:
      // 高级职称不需要越级
      return false;
  }
}

/**
 * 根据医生级别获取其可处方的药品列表（不含会诊路径）
 */
export function getPrescribableDrugs(
  doctorLevel: DoctorLevel,
): Drug[] {
  return DRUG_DATABASE.filter((d) => canPrescribe(doctorLevel, d.tier));
}

/**
 * 获取药品详情
 */
export function getDrugById(drugId: string): Drug | undefined {
  return drugMap.get(drugId);
}

/**
 * 搜索药品（按名称或英文名模糊匹配）
 */
export function searchDrugs(query: string): Drug[] {
  const lowered = query.toLowerCase();
  return DRUG_DATABASE.filter(
    (d) =>
      d.name.toLowerCase().includes(lowered) ||
      d.nameEn.toLowerCase().includes(lowered) ||
      d.id.toLowerCase().includes(lowered),
  );
}
