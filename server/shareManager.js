const db = require('./database');

const PERMISSIONS = {
    VIEW: 'view',
    FEED: 'feed',
    VIEW_LOGS: 'view_logs',
    VIEW_WATER_QUALITY: 'view_water_quality',
    VIEW_ACTIVITY: 'view_activity',
    TEMPORARY_FEED: 'temporary_feed'
};

const PERMISSION_GROUPS = {
    viewer: [
        PERMISSIONS.VIEW,
        PERMISSIONS.VIEW_LOGS,
        PERMISSIONS.VIEW_WATER_QUALITY,
        PERMISSIONS.VIEW_ACTIVITY
    ],
    feeder: [
        PERMISSIONS.VIEW,
        PERMISSIONS.VIEW_LOGS,
        PERMISSIONS.VIEW_WATER_QUALITY,
        PERMISSIONS.VIEW_ACTIVITY,
        PERMISSIONS.FEED
    ],
    temporary_feeder: [
        PERMISSIONS.VIEW,
        PERMISSIONS.VIEW_LOGS,
        PERMISSIONS.VIEW_WATER_QUALITY,
        PERMISSIONS.VIEW_ACTIVITY,
        PERMISSIONS.TEMPORARY_FEED
    ]
};

function createShareManager(options = {}) {
    const defaultShareDuration = options.defaultShareDuration || 86400000;
    const maxTemporaryFeedAmount = options.maxTemporaryFeedAmount || 3;

    function createShare(tankId, options = {}) {
        const tank = db.getFishTank(tankId);
        if (!tank) {
            return { success: false, reason: 'tank_not_found' };
        }

        const permissionGroup = options.permissionGroup || 'viewer';
        const permissions = options.permissions || PERMISSION_GROUPS[permissionGroup] || PERMISSION_GROUPS.viewer;
        
        const expiresAt = options.expiresAt 
            ? new Date(options.expiresAt).toISOString()
            : new Date(Date.now() + defaultShareDuration).toISOString();

        const share = db.createShareLink({
            tankId,
            tankName: tank.name,
            permissions,
            permissionGroup,
            expiresAt,
            maxUses: options.maxUses || null,
            createdBy: options.createdBy || 'owner',
            note: options.note || '',
            friendName: options.friendName || ''
        });

        return {
            success: true,
            share: {
                ...share,
                shareUrl: `/share/${share.code}`
            }
        };
    }

    function createTemporaryFeedShare(tankId, options = {}) {
        const tank = db.getFishTank(tankId);
        if (!tank) {
            return { success: false, reason: 'tank_not_found' };
        }

        const duration = options.duration || 3600000;
        const maxFeeds = options.maxFeeds || 1;
        const maxAmountPerFeed = Math.min(options.maxAmount || 3, maxTemporaryFeedAmount);

        const share = db.createShareLink({
            tankId,
            tankName: tank.name,
            permissions: PERMISSION_GROUPS.temporary_feeder,
            permissionGroup: 'temporary_feeder',
            expiresAt: new Date(Date.now() + duration).toISOString(),
            maxUses: null,
            maxFeeds,
            feedsUsed: 0,
            maxAmountPerFeed,
            createdBy: options.createdBy || 'owner',
            note: options.note || '临时投喂授权',
            friendName: options.friendName || ''
        });

        return {
            success: true,
            share: {
                ...share,
                shareUrl: `/share/${share.code}`,
                expiresIn: duration,
                maxFeeds,
                maxAmountPerFeed
            }
        };
    }

    function validateShare(code) {
        const result = db.validateShareLink(code);
        if (!result.valid) {
            return result;
        }

        const link = result.link;
        const tank = db.getFishTank(link.tankId);

        return {
            valid: true,
            share: {
                code: link.code,
                tankId: link.tankId,
                tankName: link.tankName,
                permissions: link.permissions,
                permissionGroup: link.permissionGroup,
                expiresAt: link.expiresAt,
                maxFeeds: link.maxFeeds,
                feedsUsed: link.feedsUsed,
                maxAmountPerFeed: link.maxAmountPerFeed,
                friendName: link.friendName
            },
            tank: tank ? {
                id: tank.id,
                name: tank.name,
                description: tank.description,
                location: tank.location,
                species: tank.species
            } : null
        };
    }

    function checkPermission(code, permission) {
        const validation = validateShare(code);
        if (!validation.valid) {
            return { allowed: false, reason: validation.reason };
        }

        const hasPermission = validation.share.permissions.includes(permission);
        if (!hasPermission) {
            return { allowed: false, reason: 'permission_denied' };
        }

        return { allowed: true, share: validation.share, tank: validation.tank };
    }

    function canFeed(code) {
        const check = checkPermission(code, PERMISSIONS.FEED);
        if (check.allowed) return check;

        const tempCheck = checkPermission(code, PERMISSIONS.TEMPORARY_FEED);
        if (!tempCheck.allowed) return tempCheck;

        const link = db.getShareLink(code);
        if (link.maxFeeds !== undefined && link.feedsUsed >= link.maxFeeds) {
            return { allowed: false, reason: 'max_feeds_reached' };
        }

        return tempCheck;
    }

    function recordFeed(code, amount) {
        const link = db.getShareLink(code);
        if (!link) {
            return { success: false, reason: 'invalid_code' };
        }

        if (link.maxFeeds !== undefined) {
            if (link.feedsUsed >= link.maxFeeds) {
                return { success: false, reason: 'max_feeds_reached' };
            }
        }

        if (link.maxAmountPerFeed && amount > link.maxAmountPerFeed) {
            return { success: false, reason: 'amount_exceeds_limit', maxAmount: link.maxAmountPerFeed };
        }

        const newFeedsUsed = (link.feedsUsed || 0) + 1;
        db.updateShareLink(code, { feedsUsed: newFeedsUsed });

        return {
            success: true,
            feedsRemaining: link.maxFeeds ? link.maxFeeds - newFeedsUsed : null
        };
    }

    function getSharesForTank(tankId) {
        return db.getShareLinks(tankId).map(link => ({
            ...link,
            isValid: isShareValid(link),
            shareUrl: `/share/${link.code}`
        }));
    }

    function isShareValid(link) {
        if (!link || !link.isActive) return false;
        if (link.expiresAt && new Date(link.expiresAt) < new Date()) return false;
        if (link.maxUses && link.usedCount >= link.maxUses) return false;
        return true;
    }

    function revokeShare(code) {
        return db.updateShareLink(code, { isActive: false });
    }

    function deleteShare(code) {
        return db.deleteShareLink(code);
    }

    function getShareStats(code) {
        const link = db.getShareLink(code);
        if (!link) return null;

        return {
            code: link.code,
            usedCount: link.usedCount || 0,
            feedsUsed: link.feedsUsed || 0,
            maxFeeds: link.maxFeeds,
            maxUses: link.maxUses,
            expiresAt: link.expiresAt,
            isExpired: link.expiresAt && new Date(link.expiresAt) < new Date(),
            timeRemaining: link.expiresAt 
                ? Math.max(0, new Date(link.expiresAt) - Date.now())
                : null
        };
    }

    function getPublicTankData(tankId, shareCode) {
        const validation = validateShare(shareCode);
        if (!validation.valid) {
            return { success: false, reason: validation.reason };
        }

        const data = {
            tank: {
                id: tankId,
                name: validation.share.tankName
            }
        };

        const perms = validation.share.permissions;

        if (perms.includes(PERMISSIONS.VIEW_WATER_QUALITY)) {
            data.waterQuality = db.getLatestWaterQuality(tankId);
        }

        if (perms.includes(PERMISSIONS.VIEW_ACTIVITY)) {
            data.activity = db.getLatestActivity(tankId);
        }

        if (perms.includes(PERMISSIONS.VIEW_LOGS)) {
            data.feedingLogs = db.getFeedingLogs(10, tankId);
        }

        return {
            success: true,
            data,
            permissions: perms,
            shareInfo: {
                code: shareCode,
                permissionGroup: validation.share.permissionGroup,
                expiresAt: validation.share.expiresAt,
                canFeed: canFeed(shareCode).allowed
            }
        };
    }

    return {
        createShare,
        createTemporaryFeedShare,
        validateShare,
        checkPermission,
        canFeed,
        recordFeed,
        getSharesForTank,
        revokeShare,
        deleteShare,
        getShareStats,
        getPublicTankData,
        PERMISSIONS,
        PERMISSION_GROUPS
    };
}

module.exports = {
    createShareManager,
    PERMISSIONS,
    PERMISSION_GROUPS
};
