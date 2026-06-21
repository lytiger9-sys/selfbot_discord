const path = require('path');
const { isMasterUser } = require('./commandUtils');

const TOP_LEVEL_GROUPS = [
    {
        key: 'admin',
        label: '관리자',
        aliases: ['관리자', 'admin'],
        summary: '관리자 패널과 라이센스 관리',
        order: 0
    },
    {
        key: 'license',
        label: '라이센스',
        aliases: ['라이센스', 'license'],
        summary: '라이센스 웹사이트로 이동',
        order: 10
    },
    {
        key: 'bank',
        label: '계좌',
        aliases: ['계좌', 'bank'],
        summary: '계좌 설정과 조회',
        order: 20
    },
    {
        key: 'info',
        label: '정보',
        aliases: ['정보', 'info'],
        summary: '핑과 유저/서버 정보 확인',
        order: 30
    },
    {
        key: 'webhook',
        label: '웹훅',
        aliases: ['웹훅', 'webhook'],
        summary: '채널 웹훅 전송과 이름, 프로필 설정',
        order: 40
    },
    {
        key: 'server-template',
        label: '서버 템플릿',
        aliases: ['서버 템플릿', '서버템플릿', '템플릿', 'template', 'server-template'],
        summary: '역할, 카테고리, 텍스트/음성 채널 복제와 적용',
        order: 50
    },
    {
        key: 'auto-messages',
        label: '자동메시지',
        aliases: ['자동메시지', '자동 메시지', 'auto-messages', 'automessages'],
        summary: 'AFK, 파트너, 스팸, 정리 자동화',
        order: 60
    },
    {
        key: 'help',
        label: '도움말',
        aliases: ['도움말', 'help'],
        summary: '명령어 안내',
        order: 70,
        includeInSummary: false
    }
];

const SUBGROUP_LABELS = new Map([
    ['index', '기본'],
    ['default', '기본'],
    ['main', '기본'],
    ['root', '기본'],
    ['afk', 'AFK'],
    ['cleanup', '정리'],
    ['partner', '파트너'],
    ['spam', '스팸']
]);

function normalizeHelpInput(value) {
    return String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[\s_\-\/.]+/g, '');
}

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getSourceDirectory(command) {
    const sourcePath = String(command?.__sourcePath || '').trim();
    if (!sourcePath) {
        return '';
    }

    return path.dirname(sourcePath);
}

function getTopLevelGroupKey(command) {
    const sourceDir = getSourceDirectory(command);
    if (!sourceDir || sourceDir === '.') {
        return 'other';
    }

    if (sourceDir.startsWith(`sales${path.sep}admin`)) {
        return 'admin';
    }

    const relativeDir = sourceDir.startsWith(`function${path.sep}`)
        ? sourceDir.slice(`function${path.sep}`.length)
        : sourceDir;

    const topLevel = relativeDir.split(path.sep).filter(Boolean)[0];
    return topLevel ? topLevel.toLowerCase() : 'other';
}

function getSubgroupKey(command) {
    const sourceDir = getSourceDirectory(command);
    if (!sourceDir || sourceDir === '.') {
        return '기본';
    }

    if (sourceDir.startsWith(`sales${path.sep}admin`)) {
        return '기본';
    }

    const relativeDir = sourceDir.startsWith(`function${path.sep}`)
        ? sourceDir.slice(`function${path.sep}`.length)
        : sourceDir;

    const parts = relativeDir.split(path.sep).filter(Boolean);
    if (parts.length < 2) {
        return '기본';
    }

    return parts[1];
}

function formatSegmentLabel(segment) {
    const normalized = String(segment || '').trim();
    if (!normalized) {
        return '기본';
    }

    const mapped = SUBGROUP_LABELS.get(normalized.toLowerCase());
    if (mapped) {
        return mapped;
    }

    return normalized.replace(/[-_]+/g, ' ');
}

function getGroupDefinition(groupKey) {
    return TOP_LEVEL_GROUPS.find(group => group.key === groupKey) || {
        key: groupKey,
        label: groupKey === 'other' ? '기타' : groupKey,
        aliases: [groupKey],
        summary: '설명이 등록되지 않았습니다.',
        order: 999,
        includeInSummary: true
    };
}

function isCommandVisible(command, userId) {
    if (!command?.name) {
        return false;
    }

    if (command.adminOnly && !isMasterUser(userId)) {
        return false;
    }

    return true;
}

function getVisibleCommands(commands, userId, { includeHelp = false } = {}) {
    return [...commands].filter(command => {
        if (!isCommandVisible(command, userId)) {
            return false;
        }

        const groupKey = getTopLevelGroupKey(command);
        if (!includeHelp && groupKey === 'help') {
            return false;
        }

        return true;
    });
}

function getSortedGroupEntries(commands, userId, options = {}) {
    const grouped = new Map();

    for (const command of getVisibleCommands(commands, userId, options)) {
        const groupKey = getTopLevelGroupKey(command);
        if (!grouped.has(groupKey)) {
            grouped.set(groupKey, []);
        }

        grouped.get(groupKey).push(command);
    }

    return [...grouped.entries()]
        .map(([groupKey, groupedCommands]) => ({
            key: groupKey,
            definition: getGroupDefinition(groupKey),
            commands: groupedCommands.sort((left, right) => String(left.name || '').localeCompare(String(right.name || ''), 'ko'))
        }))
        .filter(entry => entry.definition.includeInSummary !== false || options.includeHelp)
        .sort((left, right) => {
            const leftOrder = typeof left.definition.order === 'number' ? left.definition.order : 999;
            const rightOrder = typeof right.definition.order === 'number' ? right.definition.order : 999;

            if (leftOrder !== rightOrder) {
                return leftOrder - rightOrder;
            }

            return left.definition.label.localeCompare(right.definition.label, 'ko');
        });
}

function summarizeDescription(command) {
    const descriptionLines = String(command.description || '')
        .replace(/\r/g, '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);

    if (descriptionLines.length === 0) {
        return '설명이 등록되지 않았습니다.';
    }

    const firstLine = descriptionLines[0];
    const commandName = String(command.name || '').trim();
    const stripped = commandName
        ? firstLine
            .replace(new RegExp(`^${escapeRegExp(commandName)}\\s*\\[[^\\]]*\\]\\s*[:：-]?\\s*`, 'i'), '')
            .replace(new RegExp(`^${escapeRegExp(commandName)}\\s*\\([^)]*\\)\\s*[:：-]?\\s*`, 'i'), '')
            .replace(new RegExp(`^${escapeRegExp(commandName)}\\s*[:：-]\\s*`, 'i'), '')
            .replace(new RegExp(`^${escapeRegExp(commandName)}\\s+`, 'i'), '')
            .trim()
        : firstLine.trim();

    return stripped || firstLine.trim() || '설명이 등록되지 않았습니다.';
}

function buildCommandDetailLines(command) {
    const descriptionLines = String(command.description || '')
        .replace(/\r/g, '')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);

    const firstLine = summarizeDescription(command);
    const lines = [`• \`${command.name}\` - ${firstLine}`];

    if (descriptionLines.length > 1) {
        lines.push(`  ${descriptionLines.slice(1).join(' / ')}`);
    }

    const aliases = [...new Set(
        (Array.isArray(command.aliases) ? command.aliases : [])
            .map(alias => String(alias || '').trim())
            .filter(alias => alias && alias !== command.name)
    )];

    if (aliases.length > 0) {
        lines.push(`  별칭: ${aliases.map(alias => `\`${alias}\``).join(', ')}`);
    }

    return lines;
}

function buildSummarySections(commands, userId) {
    return getSortedGroupEntries(commands, userId).map(entry => ({
        label: entry.definition.label,
        lines: [
            `설명: ${entry.definition.summary}`,
            `명령 수: ${entry.commands.length}개`,
            `자세히: \`!도움말 ${entry.definition.label}\``
        ]
    }));
}

function buildDetailedSectionsForGroup(commands, userId, groupKey) {
    const grouped = new Map();

    for (const command of getVisibleCommands(commands, userId, { includeHelp: groupKey === 'help' })) {
        if (getTopLevelGroupKey(command) !== groupKey) {
            continue;
        }

        const subgroupKey = getSubgroupKey(command);
        if (!grouped.has(subgroupKey)) {
            grouped.set(subgroupKey, []);
        }

        grouped.get(subgroupKey).push(command);
    }

    const sections = [...grouped.entries()]
        .map(([subgroupKey, groupedCommands]) => ({
            label: formatSegmentLabel(subgroupKey),
            lines: groupedCommands
                .sort((left, right) => String(left.name || '').localeCompare(String(right.name || ''), 'ko'))
                .flatMap(buildCommandDetailLines)
        }))
        .sort((left, right) => {
            const leftPriority = left.label === '기본' ? 0 : 1;
            const rightPriority = right.label === '기본' ? 0 : 1;

            if (leftPriority !== rightPriority) {
                return leftPriority - rightPriority;
            }

            return left.label.localeCompare(right.label, 'ko');
        });

    if (sections.length === 1 && sections[0].label === '기본') {
        return [{
            label: '',
            lines: sections[0].lines
        }];
    }

    return sections;
}

function buildAllDetailedSections(commands, userId) {
    return getSortedGroupEntries(commands, userId, { includeHelp: true })
        .map(entry => {
            const subgroupSections = buildDetailedSectionsForGroup(commands, userId, entry.key);
            const lines = [];

            for (const section of subgroupSections) {
                if (section.label && (subgroupSections.length > 1 || section.label !== '기본')) {
                    lines.push(`【${section.label}】`);
                }

                lines.push(...section.lines);
            }

            return {
                label: entry.definition.label,
                lines
            };
        });
}

function resolveHelpTopic(rawArgs) {
    const normalized = normalizeHelpInput(rawArgs);
    if (!normalized) {
        return null;
    }

    const allAliases = ['all', '전체', '모두', '상세', 'full', 'detail', 'details'];
    if (allAliases.includes(normalized)) {
        return 'all';
    }

    const matchedGroup = TOP_LEVEL_GROUPS.find(group => {
        if (normalizeHelpInput(group.key) === normalized) {
            return true;
        }

        if (normalizeHelpInput(group.label) === normalized) {
            return true;
        }

        return (group.aliases || []).some(alias => normalizeHelpInput(alias) === normalized);
    });

    return matchedGroup ? matchedGroup.key : null;
}

function getHelpTopicLabel(topicKey) {
    if (topicKey === 'all') {
        return '전체';
    }

    return getGroupDefinition(topicKey).label;
}

module.exports = {
    TOP_LEVEL_GROUPS,
    buildAllDetailedSections,
    buildCommandDetailLines,
    buildDetailedSectionsForGroup,
    buildSummarySections,
    getHelpTopicLabel,
    getSortedGroupEntries,
    normalizeHelpInput,
    resolveHelpTopic
};
