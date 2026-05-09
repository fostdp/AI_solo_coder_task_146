const db = require('./database');

function createFishSpeciesManager() {
    let speciesList = [];

    function init() {
        speciesList = db.getFishSpecies();
    }

    function getAllSpecies() {
        if (speciesList.length === 0) {
            init();
        }
        return speciesList;
    }

    function getSpeciesById(id) {
        if (speciesList.length === 0) {
            init();
        }
        return speciesList.find(s => s.id === id) || null;
    }

    function addSpecies(speciesData) {
        if (speciesList.length === 0) {
            init();
        }
        const newSpecies = db.addFishSpecies(speciesData);
        speciesList.push(newSpecies);
        return newSpecies;
    }

    function updateSpecies(id, updates) {
        if (speciesList.length === 0) {
            init();
        }
        const updated = db.updateFishSpecies(id, updates);
        if (updated) {
            const index = speciesList.findIndex(s => s.id === id);
            if (index !== -1) {
                speciesList[index] = updated;
            }
        }
        return updated;
    }

    function identifySpecies(features) {
        if (speciesList.length === 0) {
            init();
        }
        
        const scores = speciesList.map(species => {
            let score = 0;
            let reasons = [];

            if (features.colorPatterns) {
                const colorScore = matchColorPattern(features.colorPatterns, species);
                score += colorScore;
                if (colorScore > 0) reasons.push('颜色匹配');
            }

            if (features.size) {
                const sizeScore = matchSize(features.size, species);
                score += sizeScore;
                if (sizeScore > 0) reasons.push('体型匹配');
            }

            if (features.behavior) {
                const behaviorScore = matchBehavior(features.behavior, species);
                score += behaviorScore;
                if (behaviorScore > 0) reasons.push('行为匹配');
            }

            if (features.waterParams) {
                const waterScore = matchWaterParams(features.waterParams, species);
                score += waterScore;
                if (waterScore > 0) reasons.push('水质参数匹配');
            }

            return { species, score, reasons, confidence: Math.min(100, score * 10) };
        });

        scores.sort((a, b) => b.score - a.score);
        const topMatches = scores.filter(s => s.score > 0).slice(0, 3);

        return {
            bestMatch: topMatches[0]?.species || null,
            confidence: topMatches[0]?.confidence || 0,
            matches: topMatches,
            allScores: scores
        };
    }

    function matchColorPattern(colorPatterns, species) {
        let score = 0;
        
        if (species.id === 'guppy' && (colorPatterns.includes('彩色') || colorPatterns.includes('斑点') || colorPatterns.includes('尾鳍大'))) {
            score += 3;
        }
        if (species.id === 'goldfish' && (colorPatterns.includes('橙色') || colorPatterns.includes('红色') || colorPatterns.includes('圆润'))) {
            score += 3;
        }
        if (species.id === 'betta' && (colorPatterns.includes('华丽') || colorPatterns.includes('大尾') || colorPatterns.includes('单独饲养'))) {
            score += 3;
        }
        if (species.id === 'neon_tetra' && (colorPatterns.includes('发光') || colorPatterns.includes('条纹') || colorPatterns.includes('群游'))) {
            score += 3;
        }
        
        return score;
    }

    function matchSize(size, species) {
        const sizeCategories = {
            small: ['guppy', 'neon_tetra', 'betta'],
            medium: ['goldfish', 'betta'],
            large: ['goldfish']
        };

        if (sizeCategories[size]?.includes(species.id)) {
            return 2;
        }
        return 0;
    }

    function matchBehavior(behavior, species) {
        let score = 0;
        const activityMap = { low: 1, medium: 2, high: 3 };
        
        if (activityMap[behavior.activityLevel] === activityMap[species.behavior?.activityLevel]) {
            score += 1;
        }

        if (behavior.social === species.behavior?.social) {
            score += 1;
        }

        return score;
    }

    function matchWaterParams(waterParams, species) {
        let score = 0;
        const sp = species.waterParams;

        if (sp.tempRange && waterParams.temperature >= sp.tempRange[0] && waterParams.temperature <= sp.tempRange[1]) {
            score += 1;
        }

        if (sp.phRange && waterParams.ph >= sp.phRange[0] && waterParams.ph <= sp.phRange[1]) {
            score += 1;
        }

        return score;
    }

    function recommendFoodForTank(tankId) {
        const tank = db.getFishTank(tankId);
        if (!tank || !tank.species || tank.species.length === 0) {
            return {
                success: false,
                reason: 'no_species',
                message: '鱼缸中还没有添加鱼的品种'
            };
        }

        const speciesData = tank.species.map(speciesId => getSpeciesById(speciesId)).filter(Boolean);
        
        if (speciesData.length === 0) {
            return {
                success: false,
                reason: 'invalid_species',
                message: '无法识别鱼缸中的鱼品种'
            };
        }

        const allFoods = [];
        const allPreferences = new Set();
        const feedingFrequencies = new Set();

        speciesData.forEach(species => {
            if (species.feeding?.recommendedFoods) {
                species.feeding.recommendedFoods.forEach(food => {
                    allFoods.push({
                        ...food,
                        species: species.name,
                        speciesId: species.id
                    });
                });
            }
            if (species.feeding?.preferredFoods) {
                species.feeding.preferredFoods.forEach(f => allPreferences.add(f));
            }
            if (species.feeding?.feedingFrequency) {
                feedingFrequencies.add(species.feeding.feedingFrequency);
            }
        });

        allFoods.sort((a, b) => (b.rating || 0) - (a.rating || 0));

        const uniqueFoods = [];
        const seen = new Set();
        allFoods.forEach(food => {
            const key = `${food.brand}-${food.type}`;
            if (!seen.has(key)) {
                seen.add(key);
                uniqueFoods.push(food);
            }
        });

        const suggestions = analyzeFeedingSuggestions(speciesData);

        return {
            success: true,
            tankId,
            tankName: tank.name,
            species: speciesData.map(s => ({ id: s.id, name: s.name, image: s.image })),
            recommendedFoods: uniqueFoods.slice(0, 5),
            preferredFoodTypes: Array.from(allPreferences),
            feedingFrequencies: Array.from(feedingFrequencies),
            suggestions
        };
    }

    function analyzeFeedingSuggestions(speciesData) {
        const suggestions = [];

        const hasAggressive = speciesData.some(s => s.behavior?.social === 'aggressive');
        const hasPeaceful = speciesData.some(s => s.behavior?.social === 'peaceful');

        if (hasAggressive && speciesData.length > 1) {
            suggestions.push({
                type: 'warning',
                message: '斗鱼等攻击性强的鱼类建议单独饲养，避免与其他鱼混养',
                priority: 'high'
            });
        }

        if (hasPeaceful && speciesData.length > 1) {
            suggestions.push({
                type: 'info',
                message: '温和的鱼可以群养，建议保持适当的种群数量',
                priority: 'low'
            });
        }

        const needsLiveFood = speciesData.some(s => 
            s.feeding?.preferredFoods?.some(f => ['红虫', '血虫', '丰年虾', '水蚤'].includes(f))
        );

        if (needsLiveFood) {
            suggestions.push({
                type: 'info',
                message: '部分鱼类喜欢活饵，建议定期投喂红虫或丰年虾补充营养',
                priority: 'medium'
            });
        }

        const hasHighActivity = speciesData.some(s => s.behavior?.activityLevel === 'high');
        if (hasHighActivity) {
            suggestions.push({
                type: 'info',
                message: '活动量大的鱼类建议每日多次少量投喂',
                priority: 'low'
            });
        }

        return suggestions;
    }

    function getCompatibleSpecies(speciesId) {
        const species = getSpeciesById(speciesId);
        if (!species) return [];

        if (speciesList.length === 0) {
            init();
        }

        const isAggressive = species.behavior?.social === 'aggressive';
        
        if (isAggressive) {
            return [];
        }

        return speciesList.filter(s => 
            s.id !== speciesId && 
            s.behavior?.social === 'peaceful'
        ).map(s => ({
            id: s.id,
            name: s.name,
            image: s.image,
            reason: '性格温和，可以混养'
        }));
    }

    init();

    return {
        getAllSpecies,
        getSpeciesById,
        addSpecies,
        updateSpecies,
        identifySpecies,
        recommendFoodForTank,
        getCompatibleSpecies
    };
}

module.exports = {
    createFishSpeciesManager
};
