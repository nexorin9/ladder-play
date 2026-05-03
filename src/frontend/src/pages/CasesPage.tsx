import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  listCases,
  getCase,
  createCase,
  updateCase,
  deleteCaseApi,
  getCaseStats,
  CaseScenario,
} from '../services/api';

const SEVERITY_LABELS: Record<string, string> = {
  mild: '轻度',
  moderate: '中度',
  severe: '重度',
  critical: '危重',
};

const SEVERITY_COLORS: Record<string, string> = {
  mild: '#22c55e',
  moderate: '#f59e0b',
  severe: '#ef4444',
  critical: '#dc2626',
};

const INFECTION_LABELS: Record<string, string> = {
  community_acquired: '社区获得性',
  nosocomial: '医院获得性',
  surgical_site: '手术部位',
  catheter_related: '导管相关',
  aspiration: '吸入性',
  opportunistic: '机会性',
  post_traumatic: '创伤后',
  device_related: '器械相关',
};

const TIER_LABELS: Record<string, string> = {
  non_restricted: '非限制使用级',
  restricted: '限制使用级',
  special_use: '特殊使用级',
};

const TIER_COLORS: Record<string, string> = {
  non_restricted: '#22c55e',
  restricted: '#f59e0b',
  special_use: '#ef4444',
};

const DIFFICULTY_LABELS: Record<number, string> = {
  1: '★☆☆☆☆',
  2: '★★☆☆☆',
  3: '★★★☆☆',
  4: '★★★★☆',
  5: '★★★★★',
};

const EMPTY_CASE: Partial<CaseScenario> = {
  title: '',
  description: '',
  severity: 'mild',
  infectionType: 'community_acquired',
  patientInfo: {
    age: 45,
    weight: 65,
    gender: 'male',
    allergies: [],
    underlyingConditions: [],
    organFunction: { liver: 'normal', renal: 'normal' },
    specialPopulation: [],
  },
  vitalSigns: {
    temperature: '36.5°C',
    heartRate: '80 bpm',
    bloodPressure: '120/80 mmHg',
    respiratoryRate: '18/min',
    oxygenSaturation: '98%',
  },
  labFindings: [],
  correctDrugIds: [],
  acceptableAlternatives: [],
  tierRequired: 'non_restricted',
  commonMistakes: [],
  tags: [],
  difficulty: 2,
};

type ModalMode = 'detail' | 'add' | 'edit' | 'delete' | null;

const INLINE_DRUG_OPTIONS = [
  { id: 'penicillin-g', name: '青霉素G', tier: 'non_restricted' },
  { id: 'amoxicillin', name: '阿莫西林', tier: 'non_restricted' },
  { id: 'ampicillin', name: '氨苄西林', tier: 'non_restricted' },
  { id: 'cefazolin', name: '头孢唑林', tier: 'non_restricted' },
  { id: 'cefuroxime', name: '头孢呋辛', tier: 'restricted' },
  { id: 'ceftriaxone', name: '头孢曲松', tier: 'restricted' },
  { id: 'ceftazidime', name: '头孢他啶', tier: 'restricted' },
  { id: 'cefepime', name: '头孢吡肟', tier: 'restricted' },
  { id: 'meropenem', name: '美罗培南', tier: 'special_use' },
  { id: 'imipenem', name: '亚胺培南', tier: 'special_use' },
  { id: 'vancomycin', name: '万古霉素', tier: 'special_use' },
  { id: 'linezolid', name: '利奈唑胺', tier: 'special_use' },
  { id: 'azithromycin', name: '阿奇霉素', tier: 'non_restricted' },
  { id: 'levofloxacin', name: '左氧氟沙星', tier: 'restricted' },
  { id: 'moxifloxacin', name: '莫西沙星', tier: 'restricted' },
  { id: 'metronidazole', name: '甲硝唑', tier: 'non_restricted' },
  { id: 'clindamycin', name: '克林霉素', tier: 'non_restricted' },
  { id: 'gentamicin', name: '庆大霉素', tier: 'non_restricted' },
  { id: 'amikacin', name: '阿米卡星', tier: 'restricted' },
  { id: 'doxycycline', name: '多西环素', tier: 'non_restricted' },
  { id: 'fluconazole', name: '氟康唑', tier: 'restricted' },
  { id: 'voriconazole', name: '伏立康唑', tier: 'special_use' },
  { id: 'piperacillin-tazo', name: '哌拉西林他唑巴坦', tier: 'restricted' },
  { id: 'cefoperazone-sulb', name: '头孢哌酮舒巴坦', tier: 'restricted' },
  { id: 'tigecycline', name: '替加环素', tier: 'special_use' },
  { id: 'colistin', name: '黏菌素', tier: 'special_use' },
  { id: 'cefaclor', name: '头孢克洛', tier: 'non_restricted' },
  { id: 'roxithromycin', name: '罗红霉素', tier: 'non_restricted' },
  { id: 'norfloxacin', name: '诺氟沙星', tier: 'non_restricted' },
  { id: 'sulfamethoxazole-tmp', name: '复方新诺明', tier: 'non_restricted' },
  { id: 'cefmetazole', name: '头孢美唑', tier: 'restricted' },
  { id: 'fosfomycin', name: '磷霉素', tier: 'non_restricted' },
];

const ALL_TAGS = [
  '社区获得性肺炎', '医院获得性肺炎', '尿路感染', '腹腔感染',
  '皮肤软组织感染', '菌血症', '术后预防', '老年', '儿童',
  '孕妇', '肝肾功能不全', '经验治疗', '目标治疗', '联合用药',
  '降阶梯治疗', 'MDR感染', '重症监护', '门诊治疗',
];

export default function CasesPage() {
  const navigate = useNavigate();

  // State
  const [cases, setCases] = useState<CaseScenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Filter state
  const [filterDifficulty, setFilterDifficulty] = useState<number | ''>('');
  const [filterSeverity, setFilterSeverity] = useState<string>('');
  const [filterInfection, setFilterInfection] = useState<string>('');
  const [filterTier, setFilterTier] = useState<string>('');
  const [filterTag, setFilterTag] = useState<string>('');

  // Stats
  const [stats, setStats] = useState<Record<string, unknown>>({});
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [availableInfectionTypes, setAvailableInfectionTypes] = useState<string[]>([]);
  const [availableDifficulties, setAvailableDifficulties] = useState<number[]>([]);
  const [availableSeverities, setAvailableSeverities] = useState<string[]>([]);
  const [availableTiers, setAvailableTiers] = useState<string[]>([]);

  // Detail modal state
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selectedCase, setSelectedCase] = useState<CaseScenario | null>(null);
  const [detailCase, setDetailCase] = useState<CaseScenario | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Add/Edit form state
  const [formData, setFormData] = useState<Partial<CaseScenario>>({ ...EMPTY_CASE });
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingName, setDeletingName] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Fetch cases
  const fetchCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters: Record<string, string> = {};
      if (filterDifficulty !== '') filters.difficulty = String(filterDifficulty);
      if (filterSeverity) filters.severity = filterSeverity;
      if (filterInfection) filters.infectionType = filterInfection;
      if (filterTier) filters.tier = filterTier;
      if (filterTag) filters.tag = filterTag;

      const result = await listCases(filters);
      setCases(result.cases || []);
    } catch (err) {
      setError('加载病例列表失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setLoading(false);
    }
  }, [filterDifficulty, filterSeverity, filterInfection, filterTier, filterTag]);

  // Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const data = await getCaseStats() as Record<string, unknown>;
      setStats(data);
      const s = data as Record<string, unknown>;
      if (Array.isArray(s.tags)) setAvailableTags(s.tags as string[]);
      if (Array.isArray(s.infectionTypes)) setAvailableInfectionTypes(s.infectionTypes as string[]);
      if (Array.isArray(s.difficulties)) setAvailableDifficulties(s.difficulties as number[]);
      if (Array.isArray(s.severities)) setAvailableSeverities(s.severities as string[]);
      if (Array.isArray(s.tiers)) setAvailableTiers(s.tiers as string[]);
    } catch {
      // silent — filter options will be derived from fetched cases
    }
  }, []);

  useEffect(() => {
    fetchCases();
    fetchStats();
  }, [fetchCases, fetchStats]);

  // Filter by search query (client-side)
  const filteredCases = cases.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      (c.description && c.description.toLowerCase().includes(q)) ||
      c.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  // Open detail modal
  const openDetail = async (caseId: string) => {
    setDetailLoading(true);
    setDetailCase(null);
    setModalMode('detail');
    try {
      const full = await getCase(caseId);
      setDetailCase(full);
    } catch (err) {
      setError('加载病例详情失败');
    } finally {
      setDetailLoading(false);
    }
  };

  // Open add modal
  const openAdd = () => {
    setFormData({
      ...EMPTY_CASE,
      id: `custom-${Date.now().toString(36)}`,
    });
    setFormErrors([]);
    setModalMode('add');
  };

  // Open edit modal
  const openEdit = async (caseId: string) => {
    setFormErrors([]);
    try {
      const full = await getCase(caseId);
      setFormData({ ...full });
      setModalMode('edit');
    } catch {
      setError('加载病例数据失败');
    }
  };

  // Open delete confirmation
  const openDelete = (caseId: string, title: string) => {
    setDeletingId(caseId);
    setDeletingName(title);
    setModalMode('delete');
  };

  // Close modal
  const closeModal = () => {
    setModalMode(null);
    setSelectedCase(null);
    setDetailCase(null);
    setFormErrors([]);
    setDeletingId(null);
    setDeletingName('');
  };

  // Form validation
  const validateForm = (): boolean => {
    const errors: string[] = [];
    if (!formData.title?.trim()) errors.push('病例标题不能为空');
    if (!formData.description?.trim()) errors.push('病例描述不能为空');
    if (!formData.correctDrugIds || formData.correctDrugIds.length === 0) {
      errors.push('请至少选择一个正确答案');
    }
    setFormErrors(errors);
    return errors.length === 0;
  };

  // Save (add or update)
  const handleSave = async () => {
    if (!validateForm()) return;
    setSaving(true);
    try {
      if (modalMode === 'add') {
        await createCase(formData);
      } else if (modalMode === 'edit') {
        await updateCase(formData.id!, formData);
      }
      closeModal();
      await fetchCases();
    } catch (err) {
      setFormErrors(['保存失败：' + (err instanceof Error ? err.message : '未知错误')]);
    } finally {
      setSaving(false);
    }
  };

  // Delete
  const handleDelete = async () => {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await deleteCaseApi(deletingId);
      closeModal();
      await fetchCases();
    } catch (err) {
      setError('删除失败：' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setDeleting(false);
    }
  };

  // Quick start single-case game
  const handleQuickPlay = async (caseId: string) => {
    navigate(`/game?singleCase=${caseId}`);
  };

  // Form field helpers
  const updateFormField = (field: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updatePatientInfo = (field: string, value: unknown) => {
    setFormData((prev) => ({
      ...prev,
      patientInfo: { ...prev.patientInfo!, [field]: value },
    }));
  };

  const toggleCorrectDrug = (drugId: string) => {
    const current = formData.correctDrugIds || [];
    const idx = current.indexOf(drugId);
    if (idx >= 0) {
      updateFormField('correctDrugIds', current.filter((id) => id !== drugId));
    } else {
      updateFormField('correctDrugIds', [...current, drugId]);
    }
  };

  const toggleTag = (tag: string) => {
    const current = formData.tags || [];
    const idx = current.indexOf(tag);
    if (idx >= 0) {
      updateFormField('tags', current.filter((t) => t !== tag));
    } else {
      updateFormField('tags', [...current, tag]);
    }
  };

  // Clear all filters
  const clearFilters = () => {
    setFilterDifficulty('');
    setFilterSeverity('');
    setFilterInfection('');
    setFilterTier('');
    setFilterTag('');
    setSearchQuery('');
  };

  const hasActiveFilters = filterDifficulty !== '' || filterSeverity || filterInfection || filterTier || filterTag || searchQuery;

  // ===== Render: Case Detail Modal =====
  function renderDetailModal() {
    if (modalMode !== 'detail') return null;
    const c = detailCase;
    return (
      <div className="modal-overlay" onClick={closeModal}>
        <div className="cases-modal cases-modal--large" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header" style={{ borderLeftColor: SEVERITY_COLORS[c?.severity || 'mild'] }}>
            <h3 className="modal-title">{c?.title || '病例详情'}</h3>
            <button className="modal-close" onClick={closeModal}>&times;</button>
          </div>
          <div className="modal-body">
            {detailLoading ? (
              <div className="cases-loading-inline">
                <div className="loading-spinner"></div>
                <p>加载中...</p>
              </div>
            ) : c ? (
              <div className="cases-detail">
                <div className="cases-detail__meta">
                  <span className="cases-detail__badge" style={{ background: SEVERITY_COLORS[c.severity] }}>
                    {SEVERITY_LABELS[c.severity] || c.severity}
                  </span>
                  <span className="cases-detail__badge cases-detail__badge--tier" style={{ background: TIER_COLORS[c.tierRequired] }}>
                    {TIER_LABELS[c.tierRequired] || c.tierRequired}
                  </span>
                  <span className="cases-detail__badge cases-detail__badge--diff">
                    {DIFFICULTY_LABELS[c.difficulty] || `难度${c.difficulty}`}
                  </span>
                  <span className="cases-detail__badge cases-detail__badge--type">
                    {INFECTION_LABELS[c.infectionType] || c.infectionType}
                  </span>
                </div>

                <div className="cases-detail__section">
                  <h4 className="cases-detail__section-title">病例描述</h4>
                  <p className="cases-detail__desc">{c.description}</p>
                </div>

                <div className="cases-detail__section">
                  <h4 className="cases-detail__section-title">患者信息</h4>
                  <div className="cases-detail__info-grid">
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">年龄</span>
                      <span className="cases-detail__info-value">{c.patientInfo.age}岁</span>
                    </div>
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">性别</span>
                      <span className="cases-detail__info-value">{c.patientInfo.gender === 'male' ? '男' : '女'}</span>
                    </div>
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">体重</span>
                      <span className="cases-detail__info-value">{c.patientInfo.weight}kg</span>
                    </div>
                    {c.patientInfo.allergies.length > 0 && (
                      <div className="cases-detail__info-item cases-detail__info-item--full">
                        <span className="cases-detail__info-label">过敏史</span>
                        <span className="cases-detail__info-value cases-detail__info-value--danger">
                          {c.patientInfo.allergies.join('、')}
                        </span>
                      </div>
                    )}
                    {c.patientInfo.underlyingConditions.length > 0 && (
                      <div className="cases-detail__info-item cases-detail__info-item--full">
                        <span className="cases-detail__info-label">基础病</span>
                        <span className="cases-detail__info-value">{c.patientInfo.underlyingConditions.join('、')}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="cases-detail__section">
                  <h4 className="cases-detail__section-title">生命体征</h4>
                  <div className="cases-detail__info-grid">
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">体温</span>
                      <span className="cases-detail__info-value">{c.vitalSigns.temperature}</span>
                    </div>
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">心率</span>
                      <span className="cases-detail__info-value">{c.vitalSigns.heartRate}</span>
                    </div>
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">血压</span>
                      <span className="cases-detail__info-value">{c.vitalSigns.bloodPressure}</span>
                    </div>
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">呼吸</span>
                      <span className="cases-detail__info-value">{c.vitalSigns.respiratoryRate}</span>
                    </div>
                    <div className="cases-detail__info-item">
                      <span className="cases-detail__info-label">血氧</span>
                      <span className="cases-detail__info-value">{c.vitalSigns.oxygenSaturation}</span>
                    </div>
                  </div>
                </div>

                <div className="cases-detail__section">
                  <h4 className="cases-detail__section-title">实验室检查</h4>
                  <ul className="cases-detail__lab-list">
                    {c.labFindings.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>

                <div className="cases-detail__section">
                  <h4 className="cases-detail__section-title">正确答案</h4>
                  <div className="cases-detail__drug-list">
                    {c.correctDrugIds.map((did) => {
                      const drug = INLINE_DRUG_OPTIONS.find((d) => d.id === did);
                      return (
                        <span
                          key={did}
                          className="cases-detail__drug-tag"
                          style={{ borderColor: TIER_COLORS[drug?.tier || 'non_restricted'], color: TIER_COLORS[drug?.tier || 'non_restricted'] }}
                        >
                          {drug?.name || did}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {c.acceptableAlternatives && c.acceptableAlternatives.length > 0 && (
                  <div className="cases-detail__section">
                    <h4 className="cases-detail__section-title">可替代方案</h4>
                    <div className="cases-detail__drug-list">
                      {c.acceptableAlternatives.map((did) => {
                        const drug = INLINE_DRUG_OPTIONS.find((d) => d.id === did);
                        return (
                          <span key={did} className="cases-detail__drug-tag cases-detail__drug-tag--alt">
                            {drug?.name || did}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {c.commonMistakes && c.commonMistakes.length > 0 && (
                  <div className="cases-detail__section">
                    <h4 className="cases-detail__section-title">常见错误</h4>
                    <ul className="cases-detail__mistake-list">
                      {c.commonMistakes.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="cases-detail__section">
                  <h4 className="cases-detail__section-title">标签</h4>
                  <div className="cases-detail__tags">
                    {c.tags.map((tag) => (
                      <span key={tag} className="tag">{tag}</span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="cases-empty-text">无法加载病例详情</p>
            )}
          </div>
          <div className="modal-actions">
            {c && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  closeModal();
                  handleQuickPlay(c.id);
                }}
                type="button"
              >
                🎮 试玩此病例
              </button>
            )}
            <button className="btn btn-secondary" onClick={closeModal}>关闭</button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Render: Add/Edit Form Modal =====
  function renderFormModal() {
    if (modalMode !== 'add' && modalMode !== 'edit') return null;
    const isEdit = modalMode === 'edit';

    return (
      <div className="modal-overlay" onClick={closeModal}>
        <div className="cases-modal cases-modal--form" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header" style={{ borderLeftColor: 'var(--color-primary)' }}>
            <h3 className="modal-title">{isEdit ? '编辑病例' : '添加自定义病例'}</h3>
            <button className="modal-close" onClick={closeModal}>&times;</button>
          </div>
          <div className="modal-body">
            {formErrors.length > 0 && (
              <div className="error-message">
                {formErrors.map((e, i) => <div key={i}>{e}</div>)}
              </div>
            )}

            <div className="cases-form">
              <div className="form-group">
                <label className="form-label">病例标题 *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="输入病例标题"
                  value={formData.title || ''}
                  onChange={(e) => updateFormField('title', e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">病例描述 *</label>
                <textarea
                  className="form-input cases-form__textarea"
                  placeholder="描述患者病情、症状、体征等"
                  rows={4}
                  value={formData.description || ''}
                  onChange={(e) => updateFormField('description', e.target.value)}
                />
              </div>

              <div className="cases-form__row">
                <div className="form-group">
                  <label className="form-label">严重程度</label>
                  <select
                    className="form-input"
                    value={formData.severity || 'mild'}
                    onChange={(e) => updateFormField('severity', e.target.value)}
                  >
                    {Object.entries(SEVERITY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">感染类型</label>
                  <select
                    className="form-input"
                    value={formData.infectionType || 'community_acquired'}
                    onChange={(e) => updateFormField('infectionType', e.target.value)}
                  >
                    {Object.entries(INFECTION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">所需药品级别</label>
                  <select
                    className="form-input"
                    value={formData.tierRequired || 'non_restricted'}
                    onChange={(e) => updateFormField('tierRequired', e.target.value)}
                  >
                    {Object.entries(TIER_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">难度</label>
                  <select
                    className="form-input"
                    value={formData.difficulty || 2}
                    onChange={(e) => updateFormField('difficulty', parseInt(e.target.value, 10))}
                  >
                    {[1, 2, 3, 4, 5].map((d) => (
                      <option key={d} value={d}>{DIFFICULTY_LABELS[d]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cases-form__row">
                <div className="form-group">
                  <label className="form-label">患者年龄</label>
                  <input
                    type="number"
                    className="form-input"
                    value={formData.patientInfo?.age || ''}
                    onChange={(e) => updatePatientInfo('age', parseInt(e.target.value, 10))}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">体重 (kg)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={formData.patientInfo?.weight || ''}
                    onChange={(e) => updatePatientInfo('weight', parseInt(e.target.value, 10))}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">性别</label>
                  <select
                    className="form-input"
                    value={formData.patientInfo?.gender || 'male'}
                    onChange={(e) => updatePatientInfo('gender', e.target.value)}
                  >
                    <option value="male">男</option>
                    <option value="female">女</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">正确答案 *（点击选择）</label>
                <div className="cases-form__drug-grid">
                  {INLINE_DRUG_OPTIONS.map((drug) => {
                    const selected = (formData.correctDrugIds || []).includes(drug.id);
                    return (
                      <button
                        key={drug.id}
                        type="button"
                        className={`cases-form__drug-btn ${selected ? 'cases-form__drug-btn--selected' : ''}`}
                        style={selected ? { borderColor: TIER_COLORS[drug.tier], background: `${TIER_COLORS[drug.tier]}15` } : {}}
                        onClick={() => toggleCorrectDrug(drug.id)}
                      >
                        <span className="cases-form__drug-name">{drug.name}</span>
                        <span
                          className="cases-form__drug-tier"
                          style={{ background: TIER_COLORS[drug.tier] }}
                        >
                          {TIER_LABELS[drug.tier]?.slice(0, 4)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">诊断标签</label>
                <div className="cases-form__tag-grid">
                  {ALL_TAGS.map((tag) => {
                    const selected = (formData.tags || []).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`cases-form__tag-btn ${selected ? 'cases-form__tag-btn--selected' : ''}`}
                        onClick={() => toggleTag(tag)}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={closeModal} type="button">取消</button>
            <button
              className="btn btn-primary"
              onClick={handleSave}
              disabled={saving}
              type="button"
            >
              {saving ? '保存中...' : (isEdit ? '更新病例' : '添加病例')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Render: Delete Confirmation Modal =====
  function renderDeleteModal() {
    if (modalMode !== 'delete') return null;
    return (
      <div className="modal-overlay" onClick={closeModal}>
        <div className="cases-modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header" style={{ borderLeftColor: 'var(--color-danger)' }}>
            <h3 className="modal-title">确认删除</h3>
            <button className="modal-close" onClick={closeModal}>&times;</button>
          </div>
          <div className="modal-body">
            <p className="cases-delete-text">
              确定要删除病例「<strong>{deletingName}</strong>」吗？此操作不可恢复。
            </p>
          </div>
          <div className="modal-actions">
            <button className="btn btn-secondary" onClick={closeModal} type="button">取消</button>
            <button
              className="btn btn-warning"
              onClick={handleDelete}
              disabled={deleting}
              type="button"
            >
              {deleting ? '删除中...' : '确认删除'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Main Render =====
  return (
    <div className="cases-page">
      <div className="cases-header">
        <div className="cases-header__left">
          <h2 className="cases-title">病例库</h2>
          <p className="cases-subtitle">
            浏览、筛选和管理抗菌药物治疗病例
            {(stats as Record<string, { total: number }>).stats && (
              <span className="cases-count">
                共 {((stats as Record<string, { total: number }>).stats?.total ?? cases.length)} 个病例
              </span>
            )}
          </p>
        </div>
        <button className="btn btn-primary" onClick={openAdd} type="button">
          ＋ 添加病例
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      {/* Filters */}
      <div className="cases-filters">
        <div className="cases-filters__search">
          <span className="cases-filters__search-icon">🔍</span>
          <input
            type="text"
            className="cases-filters__search-input"
            placeholder="搜索病例名称、描述或标签..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="cases-filters__selects">
          <select
            className="cases-filters__select"
            value={filterDifficulty !== '' ? String(filterDifficulty) : ''}
            onChange={(e) => setFilterDifficulty(e.target.value ? parseInt(e.target.value, 10) : '')}
          >
            <option value="">全部难度</option>
            {availableDifficulties.map((d) => (
              <option key={d} value={d}>{DIFFICULTY_LABELS[d]}</option>
            ))}
          </select>

          <select
            className="cases-filters__select"
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
          >
            <option value="">全部严重度</option>
            {availableSeverities.map((s) => (
              <option key={s} value={s}>{SEVERITY_LABELS[s] || s}</option>
            ))}
          </select>

          <select
            className="cases-filters__select"
            value={filterInfection}
            onChange={(e) => setFilterInfection(e.target.value)}
          >
            <option value="">全部感染类型</option>
            {availableInfectionTypes.map((t) => (
              <option key={t} value={t}>{INFECTION_LABELS[t] || t}</option>
            ))}
          </select>

          <select
            className="cases-filters__select"
            value={filterTier}
            onChange={(e) => setFilterTier(e.target.value)}
          >
            <option value="">全部药品级别</option>
            {availableTiers.map((t) => (
              <option key={t} value={t}>{TIER_LABELS[t] || t}</option>
            ))}
          </select>

          <select
            className="cases-filters__select"
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
          >
            <option value="">全部标签</option>
            {availableTags.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        {hasActiveFilters && (
          <button className="cases-filters__clear" onClick={clearFilters} type="button">
            清除全部筛选
          </button>
        )}
      </div>

      {/* Case list */}
      {loading ? (
        <div className="cases-loading">
          <div className="loading-spinner"></div>
          <p>加载病例中...</p>
        </div>
      ) : filteredCases.length === 0 ? (
        <div className="cases-empty">
          <div className="cases-empty-icon">📋</div>
          <h3>没有找到匹配的病例</h3>
          <p>{hasActiveFilters ? '尝试调整筛选条件' : '病例库暂无数据'}</p>
          {hasActiveFilters && (
            <button className="btn btn-secondary" onClick={clearFilters} type="button">清除筛选</button>
          )}
        </div>
      ) : (
        <div className="cases-grid">
          {filteredCases.map((c) => (
            <div key={c.id} className="cases-card">
              <div className="cases-card__header">
                <div className="cases-card__title-area">
                  <h3 className="cases-card__title">{c.title}</h3>
                  <span
                    className="cases-card__severity"
                    style={{ background: SEVERITY_COLORS[c.severity] || '#6b7280' }}
                  >
                    {SEVERITY_LABELS[c.severity] || c.severity}
                  </span>
                </div>
                <span className="cases-card__difficulty" title={`难度 ${c.difficulty}`}>
                  {DIFFICULTY_LABELS[c.difficulty] || `★${c.difficulty}`}
                </span>
              </div>

              <div className="cases-card__body">
                <div className="cases-card__meta">
                  <div className="cases-card__meta-item">
                    <span className="cases-card__meta-label">感染类型</span>
                    <span className="cases-card__meta-value">{INFECTION_LABELS[c.infectionType] || c.infectionType}</span>
                  </div>
                  <div className="cases-card__meta-item">
                    <span className="cases-card__meta-label">药品级别</span>
                    <span
                      className="cases-card__meta-value"
                      style={{ color: TIER_COLORS[c.tierRequired] || '#6b7280' }}
                    >
                      {TIER_LABELS[c.tierRequired] || c.tierRequired}
                    </span>
                  </div>
                </div>

                <div className="cases-card__tags">
                  {c.tags.slice(0, 4).map((tag) => (
                    <span key={tag} className="tag">{tag}</span>
                  ))}
                  {c.tags.length > 4 && <span className="tag tag--more">+{c.tags.length - 4}</span>}
                </div>
              </div>

              <div className="cases-card__actions">
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => openDetail(c.id)}
                  type="button"
                >
                  📖 详情
                </button>
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => handleQuickPlay(c.id)}
                  type="button"
                  title="以该病例开始单题游戏"
                >
                  🎮 试玩
                </button>
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => openEdit(c.id)}
                  type="button"
                >
                  ✏️ 编辑
                </button>
                <button
                  className="btn btn-sm btn-warning"
                  onClick={() => openDelete(c.id, c.title)}
                  type="button"
                >
                  🗑️ 删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {renderDetailModal()}
      {renderFormModal()}
      {renderDeleteModal()}
    </div>
  );
}
