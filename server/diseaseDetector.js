const db = require('./database');

const DISEASE_DATABASE = {
    white_spot: {
        name: '白点病',
        scientificName: 'Ichthyophthirius multifiliis',
        description: '由小瓜虫引起的常见寄生虫病，表现为鱼体表出现白色小点',
        symptoms: [
            '体表、鱼鳍、鳃上出现白色小点',
            '鱼体摩擦缸壁或装饰物',
            '鱼鳍收缩',
            '食欲下降',
            '活动量减少或异常增加'
        ],
        riskFactors: {
            temperature: { min: 15, max: 25, optimal: [20, 24] },
            stress: true
        },
        earlyIndicators: {
            activity: 'decrease',
            rubbing: true,
            finClamping: true
        },
        treatment: [
            '逐步提高水温至28-30°C',
            '使用专业白点病治疗药物',
            '保持水质清洁',
            '增加溶氧'
        ],
        severity: 'medium'
    },
    fin_rot: {
        name: '烂尾病',
        scientificName: 'Fin Rot',
        description: '细菌性感染导致鱼鳍腐烂',
        symptoms: [
            '鱼鳍边缘变白、变透明',
            '鱼鳍出现破损、撕裂',
            '鱼鳍基部发红',
            '食欲下降'
        ],
        riskFactors: {
            poorWaterQuality: true,
            highAmmonia: true,
            stress: true
        },
        earlyIndicators: {
            finAppearance: 'frayed',
            clamped: true
        },
        treatment: [
            '改善水质，定期换水',
            '使用抗菌药物',
            '保持良好的过滤系统'
        ],
        severity: 'medium'
    },
    fungus: {
        name: '水霉病',
        scientificName: 'Saprolegnia',
        description: '真菌感染，表现为体表出现棉絮状附着物',
        symptoms: [
            '体表出现白色或灰色棉絮状附着物',
            '鱼体表面溃疡',
            '鱼体摩擦缸壁',
            '活动迟缓'
        ],
        riskFactors: {
            lowTemperature: true,
            injury: true,
            poorWaterQuality: true
        },
        earlyIndicators: {
            whitePatches: true,
            lethargy: true
        },
        treatment: [
            '使用抗真菌药物',
            '提高水温',
            '改善水质',
            '隔离病鱼'
        ],
        severity: 'medium'
    },
    swim_bladder: {
        name: '鱼鳔失调症',
        description: '鱼鳔功能异常，导致鱼无法正常控制浮力',
        symptoms: [
            '鱼体侧翻或倒立',
            '无法下沉或无法上浮',
            '游泳姿态异常',
            '食欲正常但活动受限'
        ],
        riskFactors: {
            overfeeding: true,
            temperatureChange: true,
            constipation: true
        },
        earlyIndicators: {
            buoyancy: 'unstable',
            swimming: 'abnormal'
        },
        treatment: [
            '减少投喂，禁食2-3天',
            '提高水温',
            '投喂易消化的食物',
            '严重时使用药物治疗'
        ],
        severity: 'low'
    },
    dropsy: {
        name: '腹水病',
        description: '体内积水导致鱼体肿胀，鳞片竖起',
        symptoms: [
            '腹部肿胀',
            '鳞片竖起呈松果状',
            '眼球突出',
            '食欲完全丧失',
            '活动迟缓'
        ],
        riskFactors: {
            bacterialInfection: true,
            poorWaterQuality: true,
            stress: true
        },
        earlyIndicators: {
            appetite: 'loss',
            swelling: 'mild',
            lethargy: true
        },
        treatment: [
            '隔离病鱼',
            '使用抗生素治疗',
            '改善水质',
            '添加盐浴'
        ],
        severity: 'high'
    },
    velvet: {
        name: '天鹅绒病',
        description: '由卵圆鞭毛虫引起，鱼体表出现金色或褐色粉末状覆盖物',
        symptoms: [
            '体表出现金色/褐色粉尘状覆盖物',
            '鱼体摩擦缸壁',
            '鱼鳍收缩',
            '呼吸急促'
        ],
        riskFactors: {
            newFish: true,
            stress: true,
            poorWaterQuality: true
        },
        earlyIndicators: {
            scratching: true,
            clampedFins: true
        },
        treatment: [
            '使用抗寄生虫药物',
            '提高水温',
            '关灯治疗（寄生虫怕光）',
            '增加溶氧'
        ],
        severity: 'medium'
    },
    neon_disease: {
        name: '霓虹灯病',
        description: '主要感染霓虹灯鱼等小型脂鲤科鱼',
        symptoms: [
            '鱼体褪色失去光泽',
            '脊柱弯曲',
            '鱼体消瘦',
            '游泳异常'
        ],
        riskFactors: {
            speciesSpecific: ['neon_tetra'],
            newFish: true
        },
        earlyIndicators: {
            colorFading: true,
            weightLoss: true
        },
        treatment: [
            '目前无特效治疗方法',
            '隔离病鱼防止传播',
            '改善水质和环境',
            '考虑使用广谱抗菌药物'
        ],
        severity: 'high'
    },
    enteritis: {
        name: '肠炎',
        description: '肠道感染或消化不良引起的消化系统疾病',
        symptoms: [
            '食欲下降',
            '粪便呈白色丝状',
            '腹部肿胀',
            '活动迟缓'
        ],
        riskFactors: {
            overfeeding: true,
            poorFoodQuality: true,
            waterQuality: true
        },
        earlyIndicators: {
            appetite: 'reduced',
            feces: 'abnormal'
        },
        treatment: [
            '禁食2-3天',
            '投喂大蒜素或药饵',
            '改善水质',
            '减少投喂量'
        ],
        severity: 'low'
    }
};

function createDiseaseDetector(options = {}) {
    const minAlertInterval = options.minAlertInterval || 3600000;
    const activityHistorySize = options.activityHistorySize || 20;
    
    let tankStates = {};

    function getTankState(tankId) {
        if (!tankStates[tankId]) {
            tankStates[tankId] = {
                activityHistory: [],
                waterQualityHistory: [],
                lastAlertTime: 0,
                lastDiseaseDetected: null
            };
        }
        return tankStates[tankId];
    }

    function analyzeActivity(activityData, tankId) {
        const state = getTankState(tankId);
        state.activityHistory.push({
            time: Date.now(),
            ...activityData
        });

        if (state.activityHistory.length > activityHistorySize) {
            state.activityHistory.shift();
        }

        return analyzeActivityPatterns(state.activityHistory);
    }

    function analyzeActivityPatterns(history) {
        if (history.length < 10) {
            return { patterns: [], needsMoreData: true };
        }

        const patterns = [];
        const recent = history.slice(-10);
        const older = history.slice(0, -10);

        const recentAvg = recent.reduce((sum, h) => sum + (h.activityLevel || 0), 0) / recent.length;
        const olderAvg = older.length > 0 
            ? older.reduce((sum, h) => sum + (h.activityLevel || 0), 0) / older.length 
            : recentAvg;

        const activityChange = ((recentAvg - olderAvg) / (olderAvg || 50)) * 100;

        if (activityChange < -30) {
            patterns.push({
                type: 'activity_decrease',
                severity: Math.abs(activityChange) > 50 ? 'high' : 'medium',
                description: '活动量显著下降',
                possibleDiseases: ['white_spot', 'fungus', 'dropsy', 'enteritis'],
                confidence: Math.min(80, Math.abs(activityChange))
            });
        }

        if (activityChange > 30) {
            patterns.push({
                type: 'activity_increase',
                severity: 'medium',
                description: '活动量异常增加，可能因不适或瘙痒',
                possibleDiseases: ['white_spot', 'velvet'],
                confidence: 50
            });
        }

        const fishCountRecent = recent.filter(h => h.fishCount !== undefined);
        if (fishCountRecent.length >= 5) {
            const counts = fishCountRecent.map(h => h.fishCount);
            const minCount = Math.min(...counts);
            const maxCount = Math.max(...counts);
            
            if (maxCount - minCount > 2) {
                patterns.push({
                    type: 'fish_count_fluctuation',
                    severity: 'low',
                    description: '鱼群数量检测波动大，可能有鱼躲藏或异常行为',
                    confidence: 40
                });
            }
        }

        return { patterns, needsMoreData: false };
    }

    function analyzeWaterQuality(waterQuality, tankId) {
        const state = getTankState(tankId);
        state.waterQualityHistory.push({
            time: Date.now(),
            ...waterQuality
        });

        if (state.waterQualityHistory.length > 10) {
            state.waterQualityHistory.shift();
        }

        return analyzeWaterQualityRisks(waterQuality);
    }

    function analyzeWaterQualityRisks(waterQuality) {
        const risks = [];

        if (waterQuality.temperature !== undefined) {
            if (waterQuality.temperature < 20) {
                risks.push({
                    type: 'low_temperature',
                    severity: 'medium',
                    description: `水温过低 (${waterQuality.temperature}°C)，增加水霉病风险`,
                    possibleDiseases: ['fungus']
                });
            }
            if (waterQuality.temperature >= 20 && waterQuality.temperature <= 25) {
                risks.push({
                    type: 'ich_risk_temp',
                    severity: 'low',
                    description: `水温 (${waterQuality.temperature}°C) 处于小瓜虫活跃范围`,
                    possibleDiseases: ['white_spot']
                });
            }
        }

        if (waterQuality.ammonia !== undefined && waterQuality.ammonia > 0.3) {
            risks.push({
                type: 'high_ammonia',
                severity: 'high',
                description: `氨氮过高 (${waterQuality.ammonia}ppm)，会导致鱼体虚弱，容易感染疾病`,
                possibleDiseases: ['fin_rot', 'dropsy']
            });
        }

        if (waterQuality.nitrite !== undefined && waterQuality.nitrite > 0.1) {
            risks.push({
                type: 'high_nitrite',
                severity: 'high',
                description: `亚硝酸盐过高 (${waterQuality.nitrite}ppm)，导致鱼体缺氧和免疫力下降`,
                possibleDiseases: ['fin_rot']
            });
        }

        if (waterQuality.dissolvedOxygen !== undefined && waterQuality.dissolvedOxygen < 5) {
            risks.push({
                type: 'low_oxygen',
                severity: 'medium',
                description: `溶氧过低 (${waterQuality.dissolvedOxygen}mg/L)，鱼体虚弱`,
                possibleDiseases: ['swim_bladder']
            });
        }

        return risks;
    }

    function detectDiseases(activityData, waterQuality, tankId, tankSpecies = []) {
        const now = Date.now();
        const state = getTankState(tankId);

        if (now - state.lastAlertTime < minAlertInterval) {
            return {
                alerts: [],
                throttled: true,
                nextAlertTime: state.lastAlertTime + minAlertInterval
            };
        }

        const activityAnalysis = analyzeActivity(activityData, tankId);
        const waterRisks = analyzeWaterQuality(waterQuality, tankId);

        const detectedDiseases = new Map();

        activityAnalysis.patterns.forEach(pattern => {
            pattern.possibleDiseases?.forEach(diseaseId => {
                if (!detectedDiseases.has(diseaseId)) {
                    detectedDiseases.set(diseaseId, {
                        diseaseId,
                        confidence: 0,
                        evidences: [],
                        severity: DISEASE_DATABASE[diseaseId]?.severity || 'medium'
                    });
                }
                const d = detectedDiseases.get(diseaseId);
                d.confidence += pattern.confidence * 0.5;
                d.evidences.push({
                    type: pattern.type,
                    description: pattern.description
                });
            });
        });

        waterRisks.forEach(risk => {
            risk.possibleDiseases?.forEach(diseaseId => {
                if (!detectedDiseases.has(diseaseId)) {
                    detectedDiseases.set(diseaseId, {
                        diseaseId,
                        confidence: 0,
                        evidences: [],
                        severity: DISEASE_DATABASE[diseaseId]?.severity || 'medium'
                    });
                }
                const d = detectedDiseases.get(diseaseId);
                const riskConfidence = risk.severity === 'high' ? 40 : risk.severity === 'medium' ? 25 : 15;
                d.confidence += riskConfidence;
                d.evidences.push({
                    type: risk.type,
                    description: risk.description
                });
            });
        });

        tankSpecies.forEach(speciesId => {
            Object.keys(DISEASE_DATABASE).forEach(diseaseId => {
                const disease = DISEASE_DATABASE[diseaseId];
                if (disease?.riskFactors?.speciesSpecific?.includes(speciesId)) {
                    if (!detectedDiseases.has(diseaseId)) {
                        detectedDiseases.set(diseaseId, {
                            diseaseId,
                            confidence: 0,
                            evidences: [],
                            severity: disease.severity
                        });
                    }
                    const d = detectedDiseases.get(diseaseId);
                    if (d.confidence > 0) {
                        d.confidence += 10;
                    }
                }
            });
        });

        const alerts = [];
        detectedDiseases.forEach((detected, diseaseId) => {
            if (detected.confidence >= 30) {
                const diseaseInfo = DISEASE_DATABASE[diseaseId];
                alerts.push({
                    diseaseId,
                    diseaseName: diseaseInfo?.name || diseaseId,
                    scientificName: diseaseInfo?.scientificName,
                    description: diseaseInfo?.description,
                    confidence: Math.min(100, Math.round(detected.confidence)),
                    severity: detected.severity,
                    symptoms: diseaseInfo?.symptoms,
                    evidences: detected.evidences,
                    treatment: diseaseInfo?.treatment,
                    riskLevel: calculateRiskLevel(detected.confidence, detected.severity)
                });
            }
        });

        alerts.sort((a, b) => b.confidence - a.confidence);

        if (alerts.length > 0) {
            state.lastAlertTime = now;
            state.lastDiseaseDetected = alerts[0].diseaseId;
        }

        return {
            alerts,
            activityPatterns: activityAnalysis.patterns,
            waterRisks,
            throttled: false
        };
    }

    function calculateRiskLevel(confidence, severity) {
        const severityScore = { low: 1, medium: 2, high: 3 };
        const score = (confidence / 100) * (severityScore[severity] || 2);
        
        if (score >= 2.5) return 'critical';
        if (score >= 1.5) return 'high';
        if (score >= 0.8) return 'medium';
        return 'low';
    }

    function getDiseaseInfo(diseaseId) {
        return DISEASE_DATABASE[diseaseId] || null;
    }

    function getAllDiseases() {
        return Object.entries(DISEASE_DATABASE).map(([id, data]) => ({
            id,
            ...data
        }));
    }

    function getDiseaseBySymptoms(symptoms) {
        const matches = [];
        
        Object.entries(DISEASE_DATABASE).forEach(([id, disease]) => {
            let matchCount = 0;
            const matchedSymptoms = [];
            
            symptoms.forEach(symptom => {
                disease.symptoms.forEach(diseaseSymptom => {
                    if (diseaseSymptom.includes(symptom) || symptom.includes(diseaseSymptom)) {
                        matchCount++;
                        matchedSymptoms.push(diseaseSymptom);
                    }
                });
            });

            if (matchCount > 0) {
                matches.push({
                    id,
                    name: disease.name,
                    confidence: Math.min(100, matchCount / disease.symptoms.length * 100),
                    matchedSymptoms,
                    severity: disease.severity,
                    treatment: disease.treatment
                });
            }
        });

        return matches.sort((a, b) => b.confidence - a.confidence);
    }

    return {
        detectDiseases,
        analyzeActivity,
        analyzeWaterQuality,
        getDiseaseInfo,
        getAllDiseases,
        getDiseaseBySymptoms,
        DISEASE_DATABASE
    };
}

module.exports = {
    createDiseaseDetector,
    DISEASE_DATABASE
};
