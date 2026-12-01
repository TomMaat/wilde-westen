const http = require('http');
const crypto = require('crypto');
const {
    Client,
    GatewayIntentBits,
    Partials,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    PermissionFlagsBits,
    SlashCommandBuilder,
    ActivityType,
    MessageFlags,
    ChannelType,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder,
    OverwriteType
} = require('discord.js');

const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Wilde Westen bot is online');
}).listen(PORT, () => {
    console.log(`HTTP server luistert op poort ${PORT}`);
});

// Wilde Westen kleuren (bruin/zand)
const PURPLE = { main: '#8B4513', dark: '#5D2E0C', light: '#C19A6B', accent: '#A0522D', soft: '#DEB887' };

const CONFIG = {
    TOKEN: process.env.DISCORD_TOKEN,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GIST_ID: process.env.GIST_ID || '',
    SERVER_NAME: 'Wilde Westen',
    LOGO_URL: 'https://cdn.discordapp.com/attachments/1557498332262301716/1577429759615574096/ww_1.png?ex=6b108771&is=6b0f35f1&hm=934657bca7b81744dd10361c9921db19bbf97d81bd7ee73704700ede32cbe466&',

    WELCOME_CHANNEL_ID: '1572718026573484166',
    VERIFY_CHANNEL_ID: '1567280670915436705',
    VERIFY_ROLE_ID: '1554510750092099690',
    VERIFY_BUTTON_ID: 'verify_click',

    SNAP_CHANNEL_ID: '1576715831801417929',
    SNAP_ROLE_ID: '1577431372321263687',
    SNAP_BUTTON_ID: 'snap_ping_click',

    HONEYPOT_CHANNEL_ID: '1576721046495559710',
    HONEYPOT_LOG_ID: '1577430919701069927',

    CALL_CHANNEL_ID: '1577430294342934608',
    CALL_CATEGORY_ID: '1576716575250325604',

    // Alle logs naar één kanaal
    VERIFY_LOG_ID: '1577430919701069927',
    SNAP_LOG_ID: '1577430919701069927',
    CALL_LOG_ID: '1577430919701069927',
    JOIN_LEAVE_LOG_ID: '1577430919701069927',
    GIVEAWAY_LOG_ID: '1577430919701069927',
    ROLE_MANAGER_LOG_ID: '1577430919701069927',

    MEMBERS_LIST_CHANNEL_ID: '1577430517782028348',
    CUSTOM_ROLE_PANEL_CHANNEL_ID: '1577430673306685441',
    GIVEAWAY_CHANNEL_ID: '1572726669658038365',

    COUNTING_CHANNEL_ID: '1577431611580878849',

    CUSTOM_ROLE_MANAGER_ROLE_ID: '1572007566341439518',
    GIVEAWAY_MANAGER_ROLE_ID: '1572007566341439518',

    ANTI_LINK_TIMEOUT_MS: 60 * 60 * 1000,
    ANTI_LINK_WINDOW_MS: 60 * 1000,
    ANTI_LINK_WARN_THRESHOLD: 3,

    MAX_CALLS_PER_USER: 1,

    EMPTY_CALL_TIMEOUT_MS: 60 * 60 * 1000,
    EMPTY_CALL_CHECK_MS: 5 * 60 * 1000,

    ANTINUKE_ALLOWED_USERS: ['1033753872927293520'],
    ANTINUKE_LIMITS: { channelDelete: 3, roleDelete: 3, banAdd: 3, kickAdd: 3, memberRoleUpdate: 10 },
    ANTINUKE_WINDOW_MS: 10000,

    COUNTING_RESET_WAIT_MS: 4000,

    SAVE_MIN_INTERVAL_MS: 5000,
    SAVE_DEBOUNCE_MS: 1500
};

let customRoles = [];
let giveaways = {};
let countingState = {};

const GIST_FILE = 'ww.json';
let gistId = CONFIG.GIST_ID;
let kickData = { total: 0 };
let antinukeData = { enabled: true };
let joinTimes = {};
let backups = {};
let gistReady = false;

async function gistRequest(method, endpoint, body) {
    const url = `https://api.github.com${endpoint}`;
    const options = {
        method,
        headers: {
            'Authorization': `Bearer ${CONFIG.GITHUB_TOKEN}`,
            'Accept': 'application/vnd.github+json',
            'User-Agent': 'Wilde-Westen-Bot',
            'Content-Type': 'application/json'
        }
    };
    if (body) options.body = JSON.stringify(body);
    const res = await fetch(url, options);
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`GitHub API ${res.status}: ${text}`);
    }
    return res.json();
}

async function initGist() {
    if (!CONFIG.GITHUB_TOKEN) { console.log('Geen GITHUB_TOKEN ingesteld, database uitgeschakeld.'); return; }
    try {
        if (gistId) {
            await gistRequest('GET', `/gists/${gistId}`);
            gistReady = true;
            console.log(`Gist geladen: ${gistId}`);
        } else {
            const gist = await gistRequest('POST', '/gists', {
                description: 'Wilde Westen bot database',
                public: false,
                files: {
                    [GIST_FILE]: {
                        content: JSON.stringify({
                            kicks: { total: 0 }, antinuke: { enabled: true }, joinTimes: {}, customRoles: [],
                            backups: {}, giveaways: {}, countingState: {}
                        }, null, 2)
                    }
                }
            });
            gistId = gist.id; gistReady = true;
            console.log('========================================');
            console.log(`NIEUWE GIST AANGEMAAKT: ${gistId}`);
            console.log(`Zet GIST_ID=${gistId} in Render Environment`);
            console.log('========================================');
        }
        await loadFromGist();
    } catch (err) { console.error('Fout bij initialiseren gist:', err.message); }
}

async function loadFromGist() {
    if (!gistReady || !gistId) return;
    try {
        const gist = await gistRequest('GET', `/gists/${gistId}`);
        const file = gist.files[GIST_FILE];
        if (file?.content) {
            const data = JSON.parse(file.content);
            if (data.kicks) kickData = data.kicks;
            if (data.antinuke) antinukeData = data.antinuke;
            if (data.joinTimes) joinTimes = data.joinTimes;
            if (Array.isArray(data.customRoles)) customRoles = data.customRoles;
            if (data.backups) backups = data.backups;
            if (data.giveaways) giveaways = data.giveaways;
            if (data.countingState) countingState = data.countingState;
        }
    } catch (err) { console.error('Fout bij laden database:', err.message); }
    console.log(`Database geladen: kicks=${kickData.total}, antinuke=${antinukeData.enabled}, customRoles=${customRoles.length}, giveaways=${Object.keys(giveaways).length}`);
}

// --- GIST SAVE MET DEBOUNCE ---
let saveDebounceTimer = null;
let savePending = false;
let saveInFlight = false;
let lastSaveAt = 0;

function scheduleSaveToGist(delayMs = CONFIG.SAVE_DEBOUNCE_MS) {
    savePending = true;
    if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
    saveDebounceTimer = setTimeout(() => { flushSaveToGist(); }, delayMs);
}

async function flushSaveToGist() {
    if (!gistReady || !gistId) return;
    if (!savePending) return;
    if (saveInFlight) return;

    const sinceLast = Date.now() - lastSaveAt;
    if (sinceLast < CONFIG.SAVE_MIN_INTERVAL_MS) {
        scheduleSaveToGist(CONFIG.SAVE_MIN_INTERVAL_MS - sinceLast);
        return;
    }

    saveInFlight = true;
    savePending = false;
    lastSaveAt = Date.now();

    try {
        await gistRequest('PATCH', `/gists/${gistId}`, {
            files: { [GIST_FILE]: { content: JSON.stringify({
                kicks: kickData, antinuke: antinukeData, joinTimes, customRoles,
                backups, giveaways, countingState
            }, null, 2) } }
        });
    } catch (err) {
        savePending = true;
        const isRateLimit = err.message && (err.message.includes('403') || err.message.includes('rate limit'));
        if (isRateLimit) {
            console.warn('GitHub rate limit — retry over 60s');
            scheduleSaveToGist(60000);
        } else {
            console.error('Fout bij opslaan database:', err.message);
            scheduleSaveToGist(10000);
        }
    } finally {
        saveInFlight = false;
    }
}

async function saveToGist() {
    scheduleSaveToGist();
}

const FONT_MAP = {
    a: '𝐚', b: '𝐛', c: '𝐜', d: '𝐝', e: '𝐞', f: '𝐟', g: '𝐠', h: '𝐡', i: '𝐢', j: '𝐣',
    k: '𝐤', l: '𝐥', m: '𝐦', n: '𝐧', o: '𝐨', p: '𝐩', q: '𝐪', r: '𝐫', s: '𝐬', t: '𝐭',
    u: '𝐮', v: '𝐯', w: '𝐰', x: '𝐱', y: '𝐲', z: '𝐳',
    A: '𝐀', B: '𝐁', C: '𝐂', D: '𝐃', E: '𝐄', F: '𝐅', G: '𝐆', H: '𝐇', I: '𝐈', J: '𝐉',
    K: '𝐊', L: '𝐋', M: '𝐌', N: '𝐍', O: '𝐎', P: '𝐏', Q: '𝐐', R: '𝐑', S: '𝐒', T: '𝐓',
    U: '𝐔', V: '𝐕', W: '𝐖', X: '𝐗', Y: '𝐘', Z: '𝐙',
    0: '𝟎', 1: '𝟏', 2: '𝟐', 3: '𝟑', 4: '𝟒', 5: '𝟓', 6: '𝟔', 7: '𝟕', 8: '𝟖', 9: '𝟗'
};
function toFont(text) { return text.split('').map(ch => FONT_MAP[ch] || ch).join(''); }

function formatDuration(ms) {
    const sec = Math.floor(ms / 1000);
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const parts = [];
    if (d > 0) parts.push(`${d}d`);
    if (h > 0) parts.push(`${h}u`);
    if (m > 0) parts.push(`${m}m`);
    if (parts.length === 0 || s > 0) parts.push(`${s}s`);
    return parts.join(' ');
}

function parseDurationInput(input) {
    if (!input) return null;
    const match = input.toLowerCase().trim().match(/^(\d+)\s*([smhdwu])$/);
    if (!match) return null;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, u: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000, w: 7 * 24 * 60 * 60 * 1000 };
    if (!multipliers[unit]) return null;
    return value * multipliers[unit];
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildModeration,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.DirectMessages
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User]
});

const actionTracker = new Map();
const activeCalls = new Map();
const callAllowed = new Map();
const roleCountCache = new Map();
const callInfoMessages = new Map();
const linkTracker = new Map();

let membersListMessageId = null;
let membersUpdateTimeout = null;
let customRolePanelMessageId = null;

function isCustomRoleManager(interaction) {
    if (!interaction.member) return false;
    return interaction.member.roles?.cache?.has(CONFIG.CUSTOM_ROLE_MANAGER_ROLE_ID) || false;
}
function isGiveawayManager(interaction) {
    if (!interaction.member) return false;
    return interaction.member.roles?.cache?.has(CONFIG.GIVEAWAY_MANAGER_ROLE_ID) || false;
}
function isBackupManager(userId) { return CONFIG.ANTINUKE_ALLOWED_USERS.includes(userId); }

async function countRoleMembers(guild, roleId, forceFetch = false) {
    const now = Date.now();
    const cached = roleCountCache.get(roleId);
    if (!forceFetch && cached && now - cached.fetchedAt < 60000) return cached.count;
    if (forceFetch) { try { await guild.members.fetch(); } catch (err) {} }
    const role = guild.roles.cache.get(roleId);
    const count = role ? role.members.size : 0;
    roleCountCache.set(roleId, { count, fetchedAt: now });
    return count;
}

async function cleanupOldPanels(channel, markerText) {
    try {
        const messages = await channel.messages.fetch({ limit: 50 });
        const old = messages.filter(m => m.author.id === client.user.id && m.embeds.length > 0 && m.embeds[0].description && m.embeds[0].description.includes(markerText));
        for (const msg of old.values()) await msg.delete().catch(() => {});
    } catch (err) {}
}

async function clearChannel(channel) {
    try {
        let fetched;
        do {
            fetched = await channel.messages.fetch({ limit: 100 });
            if (fetched.size === 0) break;
            const recent = fetched.filter(m => Date.now() - m.createdTimestamp < 14 * 24 * 60 * 60 * 1000);
            const old = fetched.filter(m => Date.now() - m.createdTimestamp >= 14 * 24 * 60 * 60 * 1000);
            if (recent.size > 1) await channel.bulkDelete(recent, true).catch(() => {});
            else if (recent.size === 1) await recent.first().delete().catch(() => {});
            for (const m of old.values()) await m.delete().catch(() => {});
        } while (fetched.size > 0);
    } catch (err) {}
}

function updateStatus(guild) { if (!guild) return; client.user.setActivity(`${guild.memberCount} leden`, { type: ActivityType.Watching }); }

async function refreshPanel(channelId, buttonId, emoji, style, roleId) {
    try {
        const channel = await client.channels.fetch(channelId);
        if (!channel) return;
        const messages = await channel.messages.fetch({ limit: 20 });
        const panel = messages.find(m => m.author.id === client.user.id && m.components.length > 0 && m.components[0].components.some(b => b.customId === buttonId));
        if (!panel) return;
        const count = await countRoleMembers(channel.guild, roleId, false);
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(buttonId).setLabel(`${count}`).setEmoji(emoji).setStyle(style));
        await panel.edit({ components: [row] }).catch(() => {});
    } catch (err) {}
}

async function sendLog(guild, channelId, { title, description, color, thumbnail }) {
    try {
        const channel = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
        if (!channel) return;
        const embed = new EmbedBuilder().setTitle(title).setDescription(description).setColor(color || PURPLE.main).setTimestamp();
        if (thumbnail) embed.setThumbnail(thumbnail); else embed.setThumbnail(CONFIG.LOGO_URL);
        await channel.send({ embeds: [embed] }).catch(() => {});
    } catch (err) {}
}

function buildHoneypotEmbed() {
    return new EmbedBuilder()
        .setTitle('🍯 Dit is een honeypot kanaal!')
        .setDescription(
            '⚡ **Actie:** KICK\n\n' +
            '**PLAATS HIER NIETS** - Elk bericht, elke afbeelding, bijlage of sticker die hier geplaatst wordt, zorgt ervoor dat je **direct** gekickt wordt. Geen uitzonderingen!\n\n' +
            `**Totaal aantal kicks:** ${kickData.total}\n\n` +
            '🛡️ **Dit kanaal wordt 24/7 automatisch gecontroleerd**'
        )
        .setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL);
}

async function refreshHoneypotEmbed(channel) {
    try {
        const messages = await channel.messages.fetch({ limit: 50 });
        const panel = messages.find(m => m.author.id === client.user.id && m.embeds.length > 0 && m.embeds[0].description && m.embeds[0].description.includes('honeypot kanaal'));
        if (!panel) return;
        await panel.edit({ embeds: [buildHoneypotEmbed()] }).catch(() => {});
    } catch (err) {}
}

function getSortedCustomRoles() { return [...customRoles].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); }

function buildMembersEmbed(guild) {
    let body = '';
    const uniqueMembers = new Set();
    for (const cr of getSortedCustomRoles()) {
        const role = guild.roles.cache.get(cr.roleId);
        if (!role) { body += `**${cr.name} (0)**\n➤ Rol niet gevonden\n\n`; continue; }
        const members = [...role.members.values()].map(m => ({ id: m.id, name: m.displayName })).sort((a, b) => a.name.localeCompare(b.name));
        for (const m of members) uniqueMembers.add(m.id);
        body += `**${cr.name} (${members.length})**\n`;
        if (members.length > 0) for (const m of members) body += `➤ <@${m.id}>\n`;
        else body += `➤ Geen leden\n`;
        body += `\n`;
    }
    if (body.trim() === '') body = '_Nog geen rollen in de database._';
    return new EmbedBuilder()
        .setTitle('Wilde Westen Ledenlijst')
        .setColor(PURPLE.main)
        .setDescription(`**Totale Wilde Westen: ${uniqueMembers.size} leden**\n\n${body}`.slice(0, 4096))
        .setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL })
        .setThumbnail(CONFIG.LOGO_URL).setTimestamp();
}

async function updateMembersList() {
    try {
        const guild = client.guilds.cache.first();
        if (!guild) return;
        const channel = await client.channels.fetch(CONFIG.MEMBERS_LIST_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) return;
        const payload = { embeds: [buildMembersEmbed(guild)], allowedMentions: { parse: [] } };
        if (membersListMessageId) {
            try { const existing = await channel.messages.fetch(membersListMessageId); await existing.edit(payload); return; }
            catch (err) { membersListMessageId = null; }
        }
        try { const fetched = await channel.messages.fetch({ limit: 50 }); for (const m of fetched.filter(m => m.author.id === client.user.id).values()) await m.delete().catch(() => {}); } catch (err) {}
        const sent = await channel.send(payload);
        membersListMessageId = sent.id;
    } catch (err) {}
}

function scheduleMembersUpdate() {
    if (membersUpdateTimeout) return;
    membersUpdateTimeout = setTimeout(() => { membersUpdateTimeout = null; updateMembersList().catch(() => {}); }, 3000);
}

function buildCustomRolePanelEmbed() {
    let list = '';
    const sorted = getSortedCustomRoles();
    const guild = client.guilds.cache.first();
    if (sorted.length === 0) list = '_Nog geen custom rollen._';
    else for (let i = 0; i < sorted.length; i++) {
        const role = guild?.roles.cache.get(sorted[i].roleId);
        list += `**${i + 1}. ${role ? role.name : sorted[i].name}** — <@&${sorted[i].roleId}>\n`;
    }
    return new EmbedBuilder()
        .setTitle('Custom Roles Beheer')
        .setDescription('Beheer hier de custom rollen van **Wilde Westen**.\n\n**Huidige custom rollen:**\n' + list + '\n\nAlleen leden met de rol manager kunnen rollen beheren.')
        .setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL).setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL }).setTimestamp();
}

function buildCustomRolePanelRows() {
    return [
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('cr_add').setLabel('Rol toevoegen').setEmoji('➕').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('cr_remove').setLabel('Rol verwijderen').setEmoji('➖').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId('cr_rename').setLabel('Rol hernoemen').setEmoji('✏️').setStyle(ButtonStyle.Secondary)
        ),
        new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('cr_up').setLabel('Omhoog').setEmoji('⬆️').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('cr_down').setLabel('Omlaag').setEmoji('⬇️').setStyle(ButtonStyle.Primary)
        )
    ];
}

async function updateCustomRolePanel() {
    try {
        const channel = await client.channels.fetch(CONFIG.CUSTOM_ROLE_PANEL_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) return;
        const payload = { embeds: [buildCustomRolePanelEmbed()], components: buildCustomRolePanelRows() };
        if (customRolePanelMessageId) {
            try { const existing = await channel.messages.fetch(customRolePanelMessageId); await existing.edit(payload); return; }
            catch (err) { customRolePanelMessageId = null; }
        }
        try { const fetched = await channel.messages.fetch({ limit: 50 }); for (const m of fetched.filter(m => m.author.id === client.user.id).values()) await m.delete().catch(() => {}); } catch (err) {}
        const sent = await channel.send(payload);
        customRolePanelMessageId = sent.id;
    } catch (err) {}
}

async function handleAntiLink(message) {
    if (message.author.bot) return false;
    if (!message.guild) return false;
    if (message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return false;
    if (message.member?.roles?.cache?.has(CONFIG.CUSTOM_ROLE_MANAGER_ROLE_ID)) return false;
    const linkRegex = /(https?:\/\/[^\s]+)|(www\.[^\s]+)|(discord\.gg\/[^\s]+)/i;
    if (!linkRegex.test(message.content || '')) return false;
    const userId = message.author.id;
    const now = Date.now();
    const timestamps = (linkTracker.get(userId) || []).filter(t => now - t < CONFIG.ANTI_LINK_WINDOW_MS);
    timestamps.push(now);
    linkTracker.set(userId, timestamps);
    if (timestamps.length < CONFIG.ANTI_LINK_WARN_THRESHOLD) return false;
    if (timestamps.length === CONFIG.ANTI_LINK_WARN_THRESHOLD) {
        await message.channel.send({ content: `${message.author} - Je hebt **3 links** in 1 minuut gestuurd. Nog 1 link = **1 uur timeout**.` }).catch(() => {});
        return false;
    }
    try {
        await message.delete().catch(() => {});
        await message.channel.send({ content: `${message.author} - Link verwijderd. Je krijgt **1 uur timeout** voor anti-link spam.` }).catch(() => {});
        if (message.member?.moderatable) await message.member.timeout(CONFIG.ANTI_LINK_TIMEOUT_MS, 'Anti-link spam').catch(() => {});
        linkTracker.delete(userId);
        return true;
    } catch (err) { return true; }
}

// --- COUNTING ---
function buildCountingEmbed(state) {
    return new EmbedBuilder()
        .setTitle('🔢 Tel-spel')
        .setDescription(`**Huidige stand:** ${state?.current || 0}\n**Highscore:** ${state?.highScore || 0}\n\n**Regels:**\n• Typ het juiste volgende getal.\n• Je mag niet 2x achter elkaar typen.\n• Typ je iets anders of fout, dan begint het spel opnieuw bij 1.`)
        .setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL).setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL }).setTimestamp();
}

async function resetCountingChannel(state) {
    try {
        const channel = await client.channels.fetch(CONFIG.COUNTING_CHANNEL_ID).catch(() => null);
        if (!channel) return null;
        let fetched;
        do {
            fetched = await channel.messages.fetch({ limit: 100 }).catch(() => null);
            if (!fetched || fetched.size === 0) break;
            const recent = fetched.filter(m => Date.now() - m.createdTimestamp < 14 * 24 * 60 * 60 * 1000);
            const old = fetched.filter(m => Date.now() - m.createdTimestamp >= 14 * 24 * 60 * 60 * 1000);
            if (recent.size > 1) await channel.bulkDelete(recent, true).catch(() => {});
            else if (recent.size === 1) await recent.first().delete().catch(() => {});
            for (const m of old.values()) await m.delete().catch(() => {});
        } while (fetched && fetched.size > 0);
        const sent = await channel.send({ embeds: [buildCountingEmbed(state)] });
        state.lastMessageId = sent.id;
        countingState[CONFIG.COUNTING_CHANNEL_ID] = state;
        await saveToGist();
        return sent.id;
    } catch (err) { console.error('Fout bij reset counting channel:', err.message); return null; }
}

async function updateCountingEmbed(state) {
    try {
        const channel = await client.channels.fetch(CONFIG.COUNTING_CHANNEL_ID).catch(() => null);
        if (!channel) return;
        if (state.lastMessageId) {
            try { const msg = await channel.messages.fetch(state.lastMessageId); await msg.edit({ embeds: [buildCountingEmbed(state)] }); return; }
            catch (e) { state.lastMessageId = null; }
        }
        const sent = await channel.send({ embeds: [buildCountingEmbed(state)] });
        state.lastMessageId = sent.id;
        countingState[CONFIG.COUNTING_CHANNEL_ID] = state;
        await saveToGist();
    } catch (err) { console.error('Fout bij update counting embed:', err.message); }
}

async function handleCountingMessage(message) {
    if (message.author.bot) return;
    if (message.channel.id !== CONFIG.COUNTING_CHANNEL_ID) return;

    const state = countingState[message.channel.id] || { current: 0, lastUserId: null, highScore: 0, lastMessageId: null };
    const match = message.content.trim().match(/^(\d+)$/);

    const reset = async (errorText) => {
        try {
            const channel = await client.channels.fetch(CONFIG.COUNTING_CHANNEL_ID);
            await channel.send({ content: errorText }).catch(() => {});
            await new Promise(r => setTimeout(r, CONFIG.COUNTING_RESET_WAIT_MS));
        } catch (e) {}
        state.current = 0;
        state.lastUserId = null;
        countingState[message.channel.id] = state;
        await saveToGist();
        await resetCountingChannel(state);
    };

    if (!match) return reset(`❌ ${message.author} - Geen geldig getal. Het spel begint opnieuw bij **1**.`);
    const typed = parseInt(match[1], 10);
    if (state.lastUserId === message.author.id) return reset(`❌ ${message.author} - Je mag niet 2x achter elkaar typen. Het spel begint opnieuw bij **1**.`);
    if (typed !== state.current + 1) return reset(`❌ ${message.author} - Fout! Je moest **${state.current + 1}** typen. Het spel begint opnieuw bij **1**.`);

    state.current = typed;
    state.lastUserId = message.author.id;
    if (state.current > (state.highScore || 0)) state.highScore = state.current;
    countingState[message.channel.id] = state;
    await saveToGist();

    await message.react('✅').catch(() => {});
    await updateCountingEmbed(state);
}

// --- GIVEAWAY ---
function buildGiveawayEmbed(gw) {
    return new EmbedBuilder()
        .setTitle(gw.ended ? 'Giveaway afgelopen' : 'Giveaway')
        .setDescription(`**Prijs:** ${gw.prize}\n\n` + (gw.ended ? `**Winnaar(s):** ${gw.winners?.map(id => `<@${id}>`).join(', ') || '_Geen deelnemers_'}` : `**Eindigt:** <t:${Math.floor(gw.endsAt / 1000)}:R>\n**Deelnemers:** ${gw.participants.length}`))
        .setColor(PURPLE.main).setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL }).setTimestamp();
}
function buildGiveawayRows(messageId, ended) {
    if (!ended) return [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`gw_join_${messageId}`).setLabel('Deelnemen').setStyle(ButtonStyle.Success))];
    return [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`gw_reroll_${messageId}`).setLabel('Reroll').setStyle(ButtonStyle.Primary))];
}
async function startGiveawayTimer(messageId) {
    const gw = giveaways[messageId];
    if (!gw) return;
    setTimeout(async () => { await endGiveaway(messageId); }, Math.max(0, gw.endsAt - Date.now()));
}
async function endGiveaway(messageId) {
    const gw = giveaways[messageId];
    if (!gw || gw.ended) return;
    gw.ended = true;
    if (gw.participants.length === 0) gw.winners = [];
    else {
        const winners = [];
        const pool = [...gw.participants];
        for (let i = 0; i < Math.min(gw.winnersCount || 1, pool.length); i++) {
            const idx = Math.floor(Math.random() * pool.length);
            winners.push(pool[idx]);
            pool.splice(idx, 1);
        }
        gw.winners = winners;
    }
    await saveToGist();
    try {
        const channel = await client.channels.fetch(gw.channelId);
        const msg = await channel.messages.fetch(messageId);
        await msg.edit({ embeds: [buildGiveawayEmbed(gw)], components: buildGiveawayRows(messageId, true) });
        if (gw.winners.length > 0) await channel.send(`Gefeliciteerd ${gw.winners.map(id => `<@${id}>`).join(', ')}! Je hebt **${gw.prize}** gewonnen.`);
        else await channel.send(`Niemand deed mee aan de giveaway voor **${gw.prize}**.`);
    } catch (err) {}
    const guild = client.guilds.cache.first();
    if (guild) await sendLog(guild, CONFIG.GIVEAWAY_LOG_ID, {
        title: 'Giveaway afgelopen',
        description: `**Prijs:** ${gw.prize}\n**Winnaar(s):** ${gw.winners.length > 0 ? gw.winners.map(id => `<@${id}>`).join(', ') : '_Geen deelnemers_'}\n**Deelnemers:** ${gw.participants.length}`,
        color: PURPLE.dark
    });
}
async function handleGiveawayButton(interaction) {
    const customId = interaction.customId;
    if (customId.startsWith('gw_join_')) {
        const messageId = customId.replace('gw_join_', '');
        const gw = giveaways[messageId];
        if (!gw) return interaction.reply({ content: 'Deze giveaway bestaat niet meer.', flags: MessageFlags.Ephemeral });
        if (gw.ended) return interaction.reply({ content: 'Deze giveaway is al afgelopen.', flags: MessageFlags.Ephemeral });
        if (gw.participants.includes(interaction.user.id)) return interaction.reply({ content: 'Je doet al mee.', flags: MessageFlags.Ephemeral });
        gw.participants.push(interaction.user.id);
        await saveToGist();
        try {
            const channel = await client.channels.fetch(gw.channelId);
            const msg = await channel.messages.fetch(messageId);
            await msg.edit({ embeds: [buildGiveawayEmbed(gw)], components: buildGiveawayRows(messageId, false) });
        } catch (err) {}
        return interaction.reply({ content: 'Je doet mee!', flags: MessageFlags.Ephemeral });
    }
    if (customId.startsWith('gw_reroll_')) {
        const messageId = customId.replace('gw_reroll_', '');
        const gw = giveaways[messageId];
        if (!gw) return interaction.reply({ content: 'Deze giveaway bestaat niet meer.', flags: MessageFlags.Ephemeral });
        if (!isGiveawayManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
        if (!gw.winners || gw.winners.length === 0) return interaction.reply({ content: 'Nog geen winnaar.', flags: MessageFlags.Ephemeral });
        const select = new StringSelectMenuBuilder().setCustomId(`gw_reroll_old_${messageId}`).setPlaceholder('Kies de oude winnaar').addOptions(gw.winners.map(id => ({ label: `Winnaar: ${id}`, value: id })));
        return interaction.reply({ content: 'Kies de oude winnaar:', components: [new ActionRowBuilder().addComponents(select)], flags: MessageFlags.Ephemeral });
    }
}

// --- BACKUP ---
function generateBackupId() { return crypto.randomBytes(4).toString('hex').toUpperCase(); }

async function createBackup(guild, user) {
    const backupId = generateBackupId();
    const roles = guild.roles.cache.filter(r => r.id !== guild.id && !r.managed).map(r => ({ id: r.id, name: r.name, color: r.color, hoist: r.hoist, mentionable: r.mentionable, position: r.position, permissions: r.permissions.bitfield.toString() })).sort((a, b) => a.position - b.position);
    const categories = guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory).map(c => ({ id: c.id, name: c.name, position: c.position, permissionOverwrites: c.permissionOverwrites.cache.map(o => ({ id: o.id, type: o.type, allow: o.allow.bitfield.toString(), deny: o.deny.bitfield.toString() })) })).sort((a, b) => a.position - b.position);
    const channels = guild.channels.cache.filter(c => c.type !== ChannelType.GuildCategory).map(c => ({ id: c.id, name: c.name, type: c.type, position: c.position, parentId: c.parentId || null, topic: c.topic || null, nsfw: c.nsfw || false, rateLimitPerUser: c.rateLimitPerUser || 0, bitrate: c.bitrate || null, userLimit: c.userLimit || null, permissionOverwrites: c.permissionOverwrites.cache.map(o => ({ id: o.id, type: o.type, allow: o.allow.bitfield.toString(), deny: o.deny.bitfield.toString() })) })).sort((a, b) => a.position - b.position);

    backups[backupId] = {
        id: backupId, guildId: guild.id, guildName: guild.name, createdAt: Date.now(), createdBy: user.id,
        settings: { name: guild.name, verificationLevel: guild.verificationLevel, explicitContentFilter: guild.explicitContentFilter, defaultMessageNotifications: guild.defaultMessageNotifications, afkTimeout: guild.afkTimeout },
        roles, categories, channels,
        botConfig: {
            WELCOME_CHANNEL_ID: CONFIG.WELCOME_CHANNEL_ID, VERIFY_CHANNEL_ID: CONFIG.VERIFY_CHANNEL_ID, VERIFY_ROLE_ID: CONFIG.VERIFY_ROLE_ID,
            SNAP_CHANNEL_ID: CONFIG.SNAP_CHANNEL_ID, SNAP_ROLE_ID: CONFIG.SNAP_ROLE_ID, HONEYPOT_CHANNEL_ID: CONFIG.HONEYPOT_CHANNEL_ID,
            HONEYPOT_LOG_ID: CONFIG.HONEYPOT_LOG_ID, CALL_CHANNEL_ID: CONFIG.CALL_CHANNEL_ID, CALL_CATEGORY_ID: CONFIG.CALL_CATEGORY_ID,
            VERIFY_LOG_ID: CONFIG.VERIFY_LOG_ID, SNAP_LOG_ID: CONFIG.SNAP_LOG_ID, CALL_LOG_ID: CONFIG.CALL_LOG_ID,
            JOIN_LEAVE_LOG_ID: CONFIG.JOIN_LEAVE_LOG_ID, MEMBERS_LIST_CHANNEL_ID: CONFIG.MEMBERS_LIST_CHANNEL_ID,
            CUSTOM_ROLE_PANEL_CHANNEL_ID: CONFIG.CUSTOM_ROLE_PANEL_CHANNEL_ID, CUSTOM_ROLE_MANAGER_ROLE_ID: CONFIG.CUSTOM_ROLE_MANAGER_ROLE_ID,
            GIVEAWAY_CHANNEL_ID: CONFIG.GIVEAWAY_CHANNEL_ID, GIVEAWAY_LOG_ID: CONFIG.GIVEAWAY_LOG_ID, ROLE_MANAGER_LOG_ID: CONFIG.ROLE_MANAGER_LOG_ID,
            COUNTING_CHANNEL_ID: CONFIG.COUNTING_CHANNEL_ID
        },
        customRoles: JSON.parse(JSON.stringify(customRoles))
    };
    await saveToGist();
    return backupId;
}

async function loadBackup(guild, backupId) {
    const backup = backups[backupId];
    if (!backup) throw new Error('Backup niet gevonden.');
    const result = { rolesCreated: 0, rolesUpdated: 0, categoriesCreated: 0, channelsCreated: 0, channelsUpdated: 0, errors: [] };
    const roleIdMap = new Map();
    for (const r of [...backup.roles].sort((a, b) => a.position - b.position)) {
        try {
            const existing = guild.roles.cache.get(r.id) || guild.roles.cache.find(x => x.name === r.name);
            if (existing) { await existing.edit({ name: r.name, color: r.color, hoist: r.hoist, mentionable: r.mentionable, permissions: BigInt(r.permissions) }).catch(err => result.errors.push(`Rol ${r.name}: ${err.message}`)); roleIdMap.set(r.id, existing.id); result.rolesUpdated++; }
            else { const nr = await guild.roles.create({ name: r.name, color: r.color, hoist: r.hoist, mentionable: r.mentionable, permissions: BigInt(r.permissions), reason: 'Backup' }); roleIdMap.set(r.id, nr.id); result.rolesCreated++; }
        } catch (err) { result.errors.push(`Rol ${r.name}: ${err.message}`); }
    }
    const categoryIdMap = new Map();
    for (const c of [...backup.categories].sort((a, b) => a.position - b.position)) {
        try {
            const overwrites = c.permissionOverwrites.map(o => ({ id: o.type === OverwriteType.Role ? (roleIdMap.get(o.id) || o.id) : o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }));
            const existing = guild.channels.cache.get(c.id) || guild.channels.cache.find(x => x.name === c.name && x.type === ChannelType.GuildCategory);
            if (existing) { await existing.edit({ name: c.name, permissionOverwrites: overwrites }).catch(err => result.errors.push(`Cat ${c.name}: ${err.message}`)); categoryIdMap.set(c.id, existing.id); }
            else { const nc = await guild.channels.create({ name: c.name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites, reason: 'Backup' }); categoryIdMap.set(c.id, nc.id); result.categoriesCreated++; }
        } catch (err) { result.errors.push(`Cat ${c.name}: ${err.message}`); }
    }
    const channelIdMap = new Map();
    for (const c of [...backup.channels].sort((a, b) => a.position - b.position)) {
        try {
            const overwrites = c.permissionOverwrites.map(o => ({ id: o.type === OverwriteType.Role ? (roleIdMap.get(o.id) || o.id) : o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) }));
            const parentId = c.parentId ? (categoryIdMap.get(c.parentId) || c.parentId) : null;
            const existing = guild.channels.cache.get(c.id) || guild.channels.cache.find(x => x.name === c.name && x.type === c.type);
            if (existing) { await existing.edit({ name: c.name, parent: parentId, topic: c.topic || undefined, nsfw: c.nsfw, rateLimitPerUser: c.rateLimitPerUser, permissionOverwrites: overwrites }).catch(err => result.errors.push(`Kanaal ${c.name}: ${err.message}`)); channelIdMap.set(c.id, existing.id); result.channelsUpdated++; }
            else { const nc = await guild.channels.create({ name: c.name, type: c.type, parent: parentId, topic: c.topic || undefined, nsfw: c.nsfw, rateLimitPerUser: c.rateLimitPerUser, bitrate: c.bitrate || undefined, userLimit: c.userLimit || undefined, permissionOverwrites: overwrites, reason: 'Backup' }); channelIdMap.set(c.id, nc.id); result.channelsCreated++; }
        } catch (err) { result.errors.push(`Kanaal ${c.name}: ${err.message}`); }
    }
    if (backup.botConfig) {
        for (const key of Object.keys(backup.botConfig)) {
            const old = backup.botConfig[key];
            if (!old) continue;
            CONFIG[key] = roleIdMap.get(old) || channelIdMap.get(old) || old;
        }
    }
    if (Array.isArray(backup.customRoles)) customRoles = backup.customRoles.map((c, i) => ({ ...c, roleId: roleIdMap.get(c.roleId) || c.roleId, order: i }));
    await saveToGist();
    return result;
}

// --- CALL PANEL ---
function buildCallPanel() {
    const embed = new EmbedBuilder().setTitle('🔊 Calls').setDescription('Maak een call aan met de knop hieronder.\n\n**Openbaar** — iedereen met verify kan joinen.\n**Privé** — alleen jij kan mensen toelaten.\n\n**Kantoor** — stuur je eigen call-paneel opnieuw om mensen toe te voegen of te verwijderen.').setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL);
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('call_open_public').setLabel('Openbaar').setEmoji('🔊').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('call_open_private').setLabel('Privé').setEmoji('🔒').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('call_office_panel').setLabel('Kantoor').setEmoji('📋').setStyle(ButtonStyle.Secondary)
    );
    return { embeds: [embed], components: [row] };
}

async function setupCallCategory(guild) {
    try {
        const category = guild.channels.cache.get(CONFIG.CALL_CATEGORY_ID);
        if (!category) return;
        await category.permissionOverwrites.set([
            { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: CONFIG.VERIFY_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel] }
        ]);
    } catch (err) {}
}

function buildCallInfoMessage(channelId, ownerId, isPrivate) {
    const allowed = callAllowed.get(channelId) || new Set();
    let allowedList = '_Niemand anders heeft toegang._';
    if (allowed.size > 1) allowedList = Array.from(allowed).filter(id => id !== ownerId).map(id => `<@${id}>`).join('\n');
    const embed = new EmbedBuilder().setTitle(isPrivate ? '🔒 Privé call aangemaakt' : '🔊 Openbare call aangemaakt').setDescription(`**Eigenaar:** <@${ownerId}>\n**Type:** ${isPrivate ? 'Privé' : 'Openbaar'}\n**Kanaal:** <#${channelId}>\n\n**Toegang:**\n${allowedList}\n\n${isPrivate ? 'Alleen jij kan mensen toelaten of verwijderen.' : 'Iedereen met verify kan joinen.'}`).setColor(PURPLE.main).setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL });
    const rows = [];
    if (isPrivate) rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`call_allow_${channelId}`).setLabel('Iemand toelaten').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`call_remove_${channelId}`).setLabel('Iemand verwijderen').setEmoji('➖').setStyle(ButtonStyle.Secondary)
    ));
    rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`call_hide_${channelId}`).setLabel('Verberg dit bericht').setEmoji('🙈').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`call_delete_${channelId}`).setLabel('Verwijder call').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
    ));
    return { embeds: [embed], components: rows };
}

function buildCallControlMessage(channelId, ownerId, isPrivate) {
    const embed = new EmbedBuilder().setTitle(isPrivate ? '🔒 Privé call' : '🔊 Openbare call').setDescription(`**Eigenaar:** <@${ownerId}>\n**Type:** ${isPrivate ? 'Privé' : 'Openbaar'}\n\n${isPrivate ? 'Alleen de eigenaar kan mensen toelaten of verwijderen.' : 'Iedereen met verify kan joinen.'}`).setColor(PURPLE.main).setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL });
    const rows = [];
    if (isPrivate) rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`call_allow_${channelId}`).setLabel('Iemand toelaten').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`call_remove_${channelId}`).setLabel('Iemand verwijderen').setEmoji('➖').setStyle(ButtonStyle.Secondary)
    ));
    rows.push(new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`call_delete_${channelId}`).setLabel('Verwijder call').setEmoji('🗑️').setStyle(ButtonStyle.Danger)));
    return { embeds: [embed], components: rows };
}

async function updateCallControlMessage(channelId, ownerId, isPrivate) {
    try {
        const channel = await client.channels.fetch(channelId).catch(() => null);
        if (!channel) return;
        const controlId = callInfoMessages.get(channelId);
        if (!controlId) return;
        const msg = await channel.messages.fetch(controlId).catch(() => null);
        if (!msg) return;
        await msg.edit(buildCallControlMessage(channelId, ownerId, isPrivate)).catch(() => {});
    } catch (err) {}
}

async function createCall(interaction, name, isPrivate) {
    const guild = interaction.guild;
    const member = interaction.member;
    const prefix = isPrivate ? '🔒︱' : '🔊︱';
    const channelName = `${prefix}${toFont(name)}`;
    const overwrites = [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: CONFIG.VERIFY_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel], deny: isPrivate ? [PermissionFlagsBits.Connect] : [] },
        { id: member.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers] },
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers] }
    ];
    const channel = await guild.channels.create({ name: channelName, type: ChannelType.GuildVoice, parent: CONFIG.CALL_CATEGORY_ID, permissionOverwrites: overwrites, reason: `Call van ${member.user.tag}` });
    activeCalls.set(channel.id, { ownerId: member.id, isPrivate, guildId: guild.id, emptySince: Date.now() });
    callAllowed.set(channel.id, new Set([member.id]));
    const controlMsg = await channel.send(buildCallControlMessage(channel.id, member.id, isPrivate)).catch(() => null);
    if (controlMsg) callInfoMessages.set(channel.id, controlMsg.id);
    await interaction.editReply(buildCallInfoMessage(channel.id, member.id, isPrivate)).catch(() => {});
    await sendLog(guild, CONFIG.CALL_LOG_ID, {
        title: isPrivate ? '🔒 Privé call gemaakt' : '🔊 Openbare call gemaakt',
        description: `**Eigenaar:** ${member.user.tag} (\`${member.id}\`)\n**Kanaal:** <#${channel.id}>`,
        color: PURPLE.main, thumbnail: member.user.displayAvatarURL({ dynamic: true, size: 128 })
    });
}

// --- BOT ONLINE ---
client.once('ready', async () => {
    console.log(`Ingelogd als ${client.user.tag}`);
    await initGist().catch(err => console.error('Gist init fout:', err.message));

    const guild = client.guilds.cache.first();
    if (guild) { updateStatus(guild); await setupCallCategory(guild).catch(() => {}); }

    try {
        const commands = [
            new SlashCommandBuilder().setName('clear').setDescription('Verwijder berichten').addIntegerOption(o => o.setName('amount').setDescription('1-100').setRequired(true).setMinValue(1).setMaxValue(100)).setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
            new SlashCommandBuilder().setName('antinuke').setDescription('Anti-nuke aan/uit').addStringOption(o => o.setName('actie').setDescription('enable of disable').setRequired(true).addChoices({ name: 'enable', value: 'enable' }, { name: 'disable', value: 'disable' })),
            new SlashCommandBuilder().setName('refresh').setDescription('Werk ledenlijst en panel bij'),
            new SlashCommandBuilder().setName('customroles').setDescription('Vernieuw custom role panel'),
            new SlashCommandBuilder().setName('createbackup').setDescription('Maak backup'),
            new SlashCommandBuilder().setName('loadbackup').setDescription('Laad backup').addStringOption(o => o.setName('id').setDescription('Backup ID').setRequired(true)),
            new SlashCommandBuilder().setName('giveaway').setDescription('Start giveaway').addStringOption(o => o.setName('prijs').setDescription('Prijs').setRequired(true)).addStringOption(o => o.setName('duur').setDescription('10s, 1u, 1d, 2d').setRequired(true)).addIntegerOption(o => o.setName('winnaars').setDescription('Aantal').setRequired(false).setMinValue(1).setMaxValue(10)),
            new SlashCommandBuilder().setName('resetgame').setDescription('Reset een spel').addStringOption(o => o.setName('game').setDescription('Welk spel?').setRequired(true).addChoices({ name: 'Tel Spel', value: 'counting' }))
        ].map(c => c.toJSON());

        console.log(`Aantal commands: ${commands.length}`);
        console.log('Command namen:', commands.map(c => c.name).join(', '));
        await client.application.commands.set(commands);
        console.log('Slash commands geregistreerd');
    } catch (err) { console.error('Fout bij registreren commands:', err); }

    try {
        const verifyChannel = await client.channels.fetch(CONFIG.VERIFY_CHANNEL_ID);
        if (verifyChannel) {
            await cleanupOldPanels(verifyChannel, 'Welkom bij Wilde Westen');
            const verifyCount = await countRoleMembers(verifyChannel.guild, CONFIG.VERIFY_ROLE_ID, true);
            const embed = new EmbedBuilder().setTitle('Wilde Westen Verification').setDescription('Welkom bij Wilde Westen!\n\nKlik op de knop hieronder om jezelf te verifiëren.').setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL);
            const button = new ButtonBuilder().setCustomId(CONFIG.VERIFY_BUTTON_ID).setLabel(`${verifyCount}`).setEmoji('✅').setStyle(ButtonStyle.Success);
            await verifyChannel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] });
        }
    } catch (err) { console.error('Verify panel fout:', err.message); }

    try {
        await new Promise(r => setTimeout(r, 3000));
        const snapChannel = await client.channels.fetch(CONFIG.SNAP_CHANNEL_ID);
        if (snapChannel) {
            await cleanupOldPanels(snapChannel, 'Snapchat Ping');
            const snapCount = await countRoleMembers(snapChannel.guild, CONFIG.SNAP_ROLE_ID, false);
            const embed = new EmbedBuilder().setTitle('Snapchat Ping').setDescription('Klik op de knop hieronder om de **Snapchat Ping** rol te krijgen.\n\nJe krijgt dan een ping wanneer er snaps gedropped worden.').setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL);
            const button = new ButtonBuilder().setCustomId(CONFIG.SNAP_BUTTON_ID).setLabel(`${snapCount}`).setEmoji('👻').setStyle(ButtonStyle.Primary);
            await snapChannel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] });
        }
    } catch (err) { console.error('Snap panel fout:', err.message); }

    try {
        const honeyChannel = await client.channels.fetch(CONFIG.HONEYPOT_CHANNEL_ID);
        if (honeyChannel) { await clearChannel(honeyChannel); await honeyChannel.send({ embeds: [buildHoneypotEmbed()] }); }
    } catch (err) { console.error('Honeypot fout:', err.message); }

    try {
        const callChannel = await client.channels.fetch(CONFIG.CALL_CHANNEL_ID);
        if (callChannel) { await cleanupOldPanels(callChannel, 'Maak een call aan'); await callChannel.send(buildCallPanel()); }
    } catch (err) { console.error('Call panel fout:', err.message); }

    try {
        const state = countingState[CONFIG.COUNTING_CHANNEL_ID] || { current: 0, lastUserId: null, highScore: 0, lastMessageId: null };
        if (!state.highScore) state.highScore = 0;
        countingState[CONFIG.COUNTING_CHANNEL_ID] = state;
        await resetCountingChannel(state);
    } catch (err) { console.error('Counting fout:', err.message); }

    try { await updateMembersList(); } catch (err) {}
    try { await updateCustomRolePanel(); } catch (err) {}

    for (const [id, gw] of Object.entries(giveaways)) if (!gw.ended) startGiveawayTimer(id);

    setInterval(checkEmptyCalls, CONFIG.EMPTY_CALL_CHECK_MS);
    console.log('Bot is klaar.');
});

// --- MEMBER EVENTS ---
client.on('guildMemberAdd', async (member) => {
    updateStatus(member.guild); scheduleMembersUpdate();
    joinTimes[member.id] = Date.now(); await saveToGist();
    try {
        const channel = member.guild.channels.cache.get(CONFIG.WELCOME_CHANNEL_ID);
        if (channel) {
            const embed = new EmbedBuilder().setDescription(`Welkom ${member}!\nJe bent lid **${member.guild.memberCount}** van **${CONFIG.SERVER_NAME}**.`).setThumbnail(member.user.displayAvatarURL({ dynamic: true, size: 128 })).setColor(PURPLE.main).setFooter({ text: CONFIG.SERVER_NAME, iconURL: CONFIG.LOGO_URL });
            await channel.send({ embeds: [embed] }).catch(() => {});
        }
    } catch (err) {}
    try {
        const dmEmbed = new EmbedBuilder().setTitle(`Welkom bij ${CONFIG.SERVER_NAME}!`).setDescription(`Hey ${member.user.username}!\n\nLeuk dat je er bent. Verifieer jezelf in <#${CONFIG.VERIFY_CHANNEL_ID}>.`).setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL);
        await member.send({ embeds: [dmEmbed] });
    } catch (err) {}
    await sendLog(member.guild, CONFIG.JOIN_LEAVE_LOG_ID, {
        title: '📥 Lid gejoint',
        description: `**Gebruiker:** ${member.user.tag} (\`${member.id}\`)\n**Account aangemaakt:** <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>\n**Leden nu:** ${member.guild.memberCount}`,
        color: PURPLE.main, thumbnail: member.user.displayAvatarURL({ dynamic: true, size: 128 })
    });
});

client.on('guildMemberRemove', async (member) => {
    updateStatus(member.guild); scheduleMembersUpdate();
    const joinedAt = joinTimes[member.id];
    let durationText = 'Onbekend';
    if (joinedAt) { durationText = formatDuration(Date.now() - joinedAt); delete joinTimes[member.id]; await saveToGist(); }
    const hadVerify = member.roles.cache.has(CONFIG.VERIFY_ROLE_ID);
    const hadSnap = member.roles.cache.has(CONFIG.SNAP_ROLE_ID);
    await sendLog(member.guild, CONFIG.JOIN_LEAVE_LOG_ID, {
        title: '📤 Lid verlaten',
        description: `**Gebruiker:** ${member.user.tag} (\`${member.id}\`)\n**In server voor:** ${durationText}\n**Had verify:** ${hadVerify ? 'ja' : 'nee'}\n**Had snapchat ping:** ${hadSnap ? 'ja' : 'nee'}`,
        color: PURPLE.dark, thumbnail: member.user.displayAvatarURL({ dynamic: true, size: 128 })
    });
    if (hadVerify) { roleCountCache.delete(CONFIG.VERIFY_ROLE_ID); await refreshPanel(CONFIG.VERIFY_CHANNEL_ID, CONFIG.VERIFY_BUTTON_ID, '✅', ButtonStyle.Success, CONFIG.VERIFY_ROLE_ID); }
    if (hadSnap) { roleCountCache.delete(CONFIG.SNAP_ROLE_ID); await refreshPanel(CONFIG.SNAP_CHANNEL_ID, CONFIG.SNAP_BUTTON_ID, '👻', ButtonStyle.Primary, CONFIG.SNAP_ROLE_ID); }
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
    const oldVerify = oldMember.roles.cache.has(CONFIG.VERIFY_ROLE_ID);
    const newVerify = newMember.roles.cache.has(CONFIG.VERIFY_ROLE_ID);
    const oldSnap = oldMember.roles.cache.has(CONFIG.SNAP_ROLE_ID);
    const newSnap = newMember.roles.cache.has(CONFIG.SNAP_ROLE_ID);
    let rankChanged = false;
    for (const cr of customRoles) if (oldMember.roles.cache.has(cr.roleId) !== newMember.roles.cache.has(cr.roleId)) { rankChanged = true; break; }
    if (rankChanged) scheduleMembersUpdate();
    if (!oldVerify && newVerify) {
        roleCountCache.delete(CONFIG.VERIFY_ROLE_ID);
        await refreshPanel(CONFIG.VERIFY_CHANNEL_ID, CONFIG.VERIFY_BUTTON_ID, '✅', ButtonStyle.Success, CONFIG.VERIFY_ROLE_ID);
        try { await newMember.send({ embeds: [new EmbedBuilder().setTitle('Je bent geverifieerd!').setDescription(`Bedankt voor het verifiëren bij **${CONFIG.SERVER_NAME}**!\n\nJe hebt nu toegang.`).setColor(PURPLE.main).setThumbnail(CONFIG.LOGO_URL)] }); } catch (err) {}
    } else if (oldVerify && !newVerify) {
        roleCountCache.delete(CONFIG.VERIFY_ROLE_ID);
        await refreshPanel(CONFIG.VERIFY_CHANNEL_ID, CONFIG.VERIFY_BUTTON_ID, '✅', ButtonStyle.Success, CONFIG.VERIFY_ROLE_ID);
    }
    if (!oldSnap && newSnap) { roleCountCache.delete(CONFIG.SNAP_ROLE_ID); await refreshPanel(CONFIG.SNAP_CHANNEL_ID, CONFIG.SNAP_BUTTON_ID, '👻', ButtonStyle.Primary, CONFIG.SNAP_ROLE_ID); }
    else if (oldSnap && !newSnap) { roleCountCache.delete(CONFIG.SNAP_ROLE_ID); await refreshPanel(CONFIG.SNAP_CHANNEL_ID, CONFIG.SNAP_BUTTON_ID, '👻', ButtonStyle.Primary, CONFIG.SNAP_ROLE_ID); }
});

// --- ANTI-NUKE ---
function checkThreshold(userId, type) {
    const key = `${userId}:${type}`;
    const now = Date.now();
    const list = (actionTracker.get(key) || []).filter(t => now - t < CONFIG.ANTINUKE_WINDOW_MS);
    list.push(now);
    actionTracker.set(key, list);
    return list.length >= (CONFIG.ANTINUKE_LIMITS[type] || 999);
}
async function findExecutor(guild, type, targetId) {
    try {
        const logs = await guild.fetchAuditLogs({ type, limit: 5 });
        const entry = logs.entries.find(e => (!targetId || e.target?.id === targetId) && Date.now() - e.createdTimestamp < 15000);
        return entry ? entry.executor : null;
    } catch (err) { return null; }
}
async function punishUser(guild, userId, reason) {
    try {
        const member = await guild.members.fetch(userId).catch(() => null);
        if (!member) return;
        const removable = member.roles.cache.filter(r => r.id !== guild.id && guild.members.me.roles.highest.position > r.position);
        if (removable.size > 0) await member.roles.remove(removable, `Anti-nuke: ${reason}`).catch(() => {});
        await member.kick(`Anti-nuke: ${reason}`).catch(() => {});
    } catch (err) {}
}
async function handleNukeAction(guild, type, targetId) {
    if (!antinukeData.enabled) return;
    const executor = await findExecutor(guild, type, targetId);
    if (!executor || executor.id === client.user.id) return;
    if (CONFIG.ANTINUKE_ALLOWED_USERS.includes(executor.id)) return;
    if (checkThreshold(executor.id, type)) await punishUser(guild, executor.id, `Te veel ${type} acties`);
}
client.on('channelDelete', async (channel) => { if (channel.guild) await handleNukeAction(channel.guild, 'channelDelete', channel.id); });
client.on('roleDelete', async (role) => { if (role.guild) await handleNukeAction(role.guild, 'roleDelete', role.id); });
client.on('guildBanAdd', async (ban) => { await handleNukeAction(ban.guild, 'banAdd', ban.user.id); });

// --- MESSAGES ---
client.on('messageCreate', async (message) => {
    if (message.author.bot) return;
    if (message.channel.id === CONFIG.HONEYPOT_CHANNEL_ID) {
        await message.delete().catch(() => {});
        const member = message.member;
        if (!member) return;
        try {
            await member.kick('Honeypot');
            kickData.total += 1;
            await saveToGist();
            await refreshHoneypotEmbed(message.channel);
            await sendLog(message.guild, CONFIG.HONEYPOT_LOG_ID, {
                title: '🍯 Honeypot kick',
                description: `**Gebruiker:** ${message.author.tag} (\`${message.author.id}\`)\n**Actie:** KICK\n**Totaal aantal kicks:** ${kickData.total}`,
                color: PURPLE.dark, thumbnail: message.author.displayAvatarURL({ dynamic: true, size: 128 })
            });
        } catch (err) {}
        return;
    }
    if (message.channel.id === CONFIG.COUNTING_CHANNEL_ID) { await handleCountingMessage(message); return; }
    if (message.guild) {
        const protectedChannels = [CONFIG.HONEYPOT_CHANNEL_ID, CONFIG.HONEYPOT_LOG_ID, CONFIG.VERIFY_LOG_ID, CONFIG.SNAP_LOG_ID, CONFIG.CALL_LOG_ID, CONFIG.JOIN_LEAVE_LOG_ID, CONFIG.MEMBERS_LIST_CHANNEL_ID, CONFIG.CUSTOM_ROLE_PANEL_CHANNEL_ID, CONFIG.GIVEAWAY_CHANNEL_ID, CONFIG.GIVEAWAY_LOG_ID, CONFIG.ROLE_MANAGER_LOG_ID, CONFIG.COUNTING_CHANNEL_ID];
        if (!protectedChannels.includes(message.channel.id)) { const deleted = await handleAntiLink(message); if (deleted) return; }
    }
});

// --- VOICE ---
client.on('voiceStateUpdate', async (oldState, newState) => {
    const channelId = oldState.channelId || newState.channelId;
    if (!channelId || !activeCalls.has(channelId)) return;
    const call = activeCalls.get(channelId);
    if (!call) return;
    const channel = newState.guild.channels.cache.get(channelId) || oldState.guild.channels.cache.get(channelId);
    if (!channel) return;
    if (oldState.channelId === channelId && newState.channelId !== channelId && oldState.id === call.ownerId) {
        await channel.delete('Eigenaar verliet call').catch(() => {});
        activeCalls.delete(channelId); callAllowed.delete(channelId); callInfoMessages.delete(channelId); return;
    }
    const members = channel.members.filter(m => !m.user.bot);
    if (members.size === 0) { if (!call.emptySince) call.emptySince = Date.now(); }
    else call.emptySince = null;
    activeCalls.set(channelId, call);
});

async function checkEmptyCalls() {
    const now = Date.now();
    for (const [channelId, call] of activeCalls.entries()) {
        try {
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (!channel) { activeCalls.delete(channelId); callAllowed.delete(channelId); callInfoMessages.delete(channelId); continue; }
            const members = channel.members.filter(m => !m.user.bot);
            if (members.size > 0) { call.emptySince = null; activeCalls.set(channelId, call); continue; }
            if (!call.emptySince) { call.emptySince = now; activeCalls.set(channelId, call); continue; }
            if (now - call.emptySince >= CONFIG.EMPTY_CALL_TIMEOUT_MS) {
                await channel.delete('Leeg').catch(() => {});
                activeCalls.delete(channelId); callAllowed.delete(channelId); callInfoMessages.delete(channelId);
            }
        } catch (err) {}
    }
}

// --- INTERACTIONS ---
client.on('interactionCreate', async (interaction) => {

    if (interaction.isChatInputCommand()) {
        if (interaction.commandName === 'clear') {
            if (!interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const amount = interaction.options.getInteger('amount');
            try { await interaction.channel.bulkDelete(amount, true); await interaction.reply({ content: `${amount} verwijderd.`, flags: MessageFlags.Ephemeral }); }
            catch (err) { await interaction.reply({ content: 'Mislukt.', flags: MessageFlags.Ephemeral }); }
        }
        if (interaction.commandName === 'antinuke') {
            if (!CONFIG.ANTINUKE_ALLOWED_USERS.includes(interaction.user.id)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const actie = interaction.options.getString('actie');
            if (actie === 'enable') { antinukeData.enabled = true; await saveToGist(); return interaction.reply({ content: 'Anti-nuke **aan**.', flags: MessageFlags.Ephemeral }); }
            if (actie === 'disable') { antinukeData.enabled = false; await saveToGist(); return interaction.reply({ content: 'Anti-nuke **uit**.', flags: MessageFlags.Ephemeral }); }
        }
        if (interaction.commandName === 'refresh') {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            await updateMembersList(); await updateCustomRolePanel();
            return interaction.editReply({ content: '✅ Bijgewerkt.' });
        }
        if (interaction.commandName === 'customroles') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            await updateCustomRolePanel();
            return interaction.editReply({ content: '✅ Vernieuwd.' });
        }
        if (interaction.commandName === 'createbackup') {
            if (!isBackupManager(interaction.user.id)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const id = await createBackup(interaction.guild, interaction.user);
            try { await interaction.user.send({ embeds: [new EmbedBuilder().setTitle('✅ Backup').setDescription(`**ID:** \`${id}\``).setColor(PURPLE.main)] }); } catch (err) {}
            return interaction.editReply({ content: '✅ Backup gemaakt. Code in DM.' });
        }
        if (interaction.commandName === 'loadbackup') {
            if (!isBackupManager(interaction.user.id)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const id = interaction.options.getString('id').toUpperCase();
            if (!backups[id]) return interaction.reply({ content: 'Niet gevonden.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const r = await loadBackup(interaction.guild, id);
            return interaction.editReply({ content: `✅ Geladen. Rollen: ${r.rolesCreated}, kanalen: ${r.channelsCreated}.` });
        }
        if (interaction.commandName === 'giveaway') {
            if (!isGiveawayManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const durationMs = parseDurationInput(interaction.options.getString('duur'));
            if (!durationMs) return interaction.reply({ content: 'Ongeldige duur.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const channel = await client.channels.fetch(CONFIG.GIVEAWAY_CHANNEL_ID);
            const data = { channelId: CONFIG.GIVEAWAY_CHANNEL_ID, prize: interaction.options.getString('prijs'), endsAt: Date.now() + durationMs, winnersCount: interaction.options.getInteger('winnaars') || 1, participants: [], winners: [], ended: false, hostId: interaction.user.id };
            const sent = await channel.send({ embeds: [buildGiveawayEmbed(data)] });
            data.messageId = sent.id; giveaways[sent.id] = data;
            await saveToGist();
            await sent.edit({ embeds: [buildGiveawayEmbed(data)], components: buildGiveawayRows(sent.id, false) });
            startGiveawayTimer(sent.id);
            return interaction.editReply({ content: `✅ Giveaway in <#${CONFIG.GIVEAWAY_CHANNEL_ID}>.` });
        }
        if (interaction.commandName === 'resetgame') {
            const game = interaction.options.getString('game');
            if (game === 'counting') {
                if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
                await interaction.deferReply({ flags: MessageFlags.Ephemeral });
                const state = countingState[CONFIG.COUNTING_CHANNEL_ID] || { current: 0, lastUserId: null, highScore: 0, lastMessageId: null };
                state.current = 0; state.lastUserId = null;
                countingState[CONFIG.COUNTING_CHANNEL_ID] = state;
                await saveToGist();
                await resetCountingChannel(state);
                return interaction.editReply({ content: '✅ Gereset. Highscore bewaard.' });
            }
            return interaction.reply({ content: 'Onbekend.', flags: MessageFlags.Ephemeral });
        }
        return;
    }

    if (interaction.isModalSubmit()) {
        if (interaction.customId === 'call_modal_public' || interaction.customId === 'call_modal_private') {
            const isPrivate = interaction.customId === 'call_modal_private';
            const name = interaction.fields.getTextInputValue('call_name');
            await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
            let active = 0;
            for (const [, c] of activeCalls.entries()) if (c.ownerId === interaction.user.id) active++;
            if (active >= CONFIG.MAX_CALLS_PER_USER) return interaction.editReply({ content: '❌ Je hebt al een actieve call.' });
            try { await createCall(interaction, name, isPrivate); } catch (err) { await interaction.editReply({ content: 'Kon call niet maken.' }).catch(() => {}); }
            return;
        }
        if (interaction.customId === 'cr_modal_add') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const raw = interaction.fields.getTextInputValue('cr_name').trim();
            if (!raw) return interaction.editReply({ content: 'Ongeldig.' });
            const fontName = toFont(raw);
            const newRole = await interaction.guild.roles.create({ name: fontName, color: 0x8B4513, reason: `Custom role door ${interaction.user.tag}` });
            customRoles.push({ name: fontName, roleId: newRole.id, order: customRoles.length });
            await saveToGist();
            await updateCustomRolePanel();
            await updateMembersList();
            return interaction.editReply({ content: `✅ Rol **${fontName}** aangemaakt.` });
        }
        if (interaction.customId.startsWith('cr_modal_rename_')) {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const roleId = interaction.customId.replace('cr_modal_rename_', '');
            const raw = interaction.fields.getTextInputValue('cr_name').trim();
            const cr = customRoles.find(c => c.roleId === roleId);
            if (!cr) return interaction.editReply({ content: 'Niet gevonden.' });
            const fontName = toFont(raw);
            const role = interaction.guild.roles.cache.get(roleId);
            if (role) await role.setName(fontName).catch(() => {});
            cr.name = fontName;
            await saveToGist();
            await updateCustomRolePanel();
            await updateMembersList();
            return interaction.editReply({ content: `✅ Hernoemd naar **${fontName}**.` });
        }
        return;
    }

    if (interaction.isStringSelectMenu()) {
        if (interaction.customId === 'cr_select_remove') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const roleId = interaction.values[0];
            const idx = customRoles.findIndex(c => c.roleId === roleId);
            if (idx === -1) return interaction.editReply({ content: 'Niet gevonden.' });
            const role = interaction.guild.roles.cache.get(roleId);
            if (role) await role.delete().catch(() => {});
            customRoles.splice(idx, 1);
            customRoles.forEach((c, i) => c.order = i);
            await saveToGist();
            await updateCustomRolePanel();
            await updateMembersList();
            return interaction.editReply({ content: '✅ Verwijderd.' });
        }
        if (interaction.customId === 'cr_select_rename') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const roleId = interaction.values[0];
            const cr = customRoles.find(c => c.roleId === roleId);
            if (!cr) return interaction.reply({ content: 'Niet gevonden.', flags: MessageFlags.Ephemeral });
            const modal = new ModalBuilder().setCustomId(`cr_modal_rename_${roleId}`).setTitle('Hernoemen');
            const input = new TextInputBuilder().setCustomId('cr_name').setLabel('Nieuwe naam').setStyle(TextInputStyle.Short).setMaxLength(50).setRequired(true).setValue(cr.name);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (interaction.customId === 'cr_select_move') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const [roleId, dir] = interaction.values[0].split(':');
            const idx = customRoles.findIndex(c => c.roleId === roleId);
            if (idx === -1) return interaction.editReply({ content: 'Niet gevonden.' });
            const target = dir === 'up' ? idx - 1 : idx + 1;
            if (target < 0 || target >= customRoles.length) return interaction.editReply({ content: 'Kan niet.' });
            [customRoles[idx], customRoles[target]] = [customRoles[target], customRoles[idx]];
            customRoles.forEach((c, i) => c.order = i);
            await saveToGist();
            await updateCustomRolePanel();
            await updateMembersList();
            return interaction.editReply({ content: '✅ Aangepast.' });
        }
        if (interaction.customId.startsWith('gw_reroll_old_')) {
            if (!isGiveawayManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const messageId = interaction.customId.replace('gw_reroll_old_', '');
            const gw = giveaways[messageId];
            if (!gw) return interaction.reply({ content: 'Bestaat niet meer.', flags: MessageFlags.Ephemeral });
            const oldWinner = interaction.values[0];
            const eligible = gw.participants.filter(id => !gw.winners.includes(id) && id !== oldWinner);
            if (eligible.length === 0) return interaction.reply({ content: 'Geen andere deelnemers.', flags: MessageFlags.Ephemeral });
            const select = new StringSelectMenuBuilder().setCustomId(`gw_reroll_new_${messageId}_${oldWinner}`).setPlaceholder('Nieuwe winnaar').addOptions(eligible.slice(0, 25).map(id => ({ label: `Deelnemer ${id}`, value: id })));
            return interaction.update({ content: `Oude winnaar: <@${oldWinner}>. Kies nieuwe:`, components: [new ActionRowBuilder().addComponents(select)] });
        }
        if (interaction.customId.startsWith('gw_reroll_new_')) {
            if (!isGiveawayManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const parts = interaction.customId.replace('gw_reroll_new_', '').split('_');
            const oldWinner = parts.pop();
            const messageId = parts.join('_');
            const gw = giveaways[messageId];
            if (!gw) return interaction.reply({ content: 'Bestaat niet meer.', flags: MessageFlags.Ephemeral });
            const newWinner = interaction.values[0];
            const idx = gw.winners.indexOf(oldWinner);
            if (idx === -1) return interaction.reply({ content: 'Ongeldig.', flags: MessageFlags.Ephemeral });
            gw.winners[idx] = newWinner;
            await saveToGist();
            try {
                const channel = await client.channels.fetch(gw.channelId);
                const msg = await channel.messages.fetch(messageId);
                await msg.edit({ embeds: [buildGiveawayEmbed(gw)], components: buildGiveawayRows(messageId, true) });
                await channel.send(`🔁 Nieuwe winnaar: <@${newWinner}>!`);
            } catch (err) {}
            return interaction.update({ content: `✅ Nieuwe winnaar: <@${newWinner}>.`, components: [] });
        }
        if (interaction.customId.startsWith('call_allow_select_')) {
            const channelId = interaction.customId.replace('call_allow_select_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const userId = interaction.values[0];
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (!channel) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            await channel.permissionOverwrites.edit(userId, { ViewChannel: true, Connect: true }).catch(() => {});
            const allowed = callAllowed.get(channelId) || new Set();
            allowed.add(userId);
            callAllowed.set(channelId, allowed);
            await updateCallControlMessage(channelId, call.ownerId, call.isPrivate);
            await interaction.update({ content: `✅ <@${userId}> toegevoegd.`, components: [] });
            return;
        }
        if (interaction.customId.startsWith('call_remove_select_')) {
            const channelId = interaction.customId.replace('call_remove_select_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const userId = interaction.values[0];
            if (userId === call.ownerId) return interaction.reply({ content: 'Je kan de eigenaar niet verwijderen.', flags: MessageFlags.Ephemeral });
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (!channel) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            await channel.permissionOverwrites.delete(userId).catch(() => {});
            const member = await interaction.guild.members.fetch(userId).catch(() => null);
            if (member && member.voice.channelId === channelId) await member.voice.disconnect().catch(() => {});
            const allowed = callAllowed.get(channelId) || new Set();
            allowed.delete(userId);
            callAllowed.set(channelId, allowed);
            await updateCallControlMessage(channelId, call.ownerId, call.isPrivate);
            await interaction.update({ content: `✅ <@${userId}> verwijderd.`, components: [] });
            return;
        }
        return;
    }

    if (interaction.isButton()) {
        const id = interaction.customId;

        // Verify
        if (id === CONFIG.VERIFY_BUTTON_ID) {
            const member = interaction.member;
            if (member.roles.cache.has(CONFIG.VERIFY_ROLE_ID)) return interaction.reply({ content: 'Je bent al geverifieerd.', flags: MessageFlags.Ephemeral });
            await member.roles.add(CONFIG.VERIFY_ROLE_ID).catch(() => {});
            await sendLog(interaction.guild, CONFIG.VERIFY_LOG_ID, {
                title: '✅ Geverifieerd',
                description: `**Gebruiker:** ${interaction.user.tag} (\`${interaction.user.id}\`)`,
                color: PURPLE.main, thumbnail: interaction.user.displayAvatarURL({ dynamic: true, size: 128 })
            });
            return interaction.reply({ content: '✅ Je bent geverifieerd!', flags: MessageFlags.Ephemeral });
        }

        // Snap ping
        if (id === CONFIG.SNAP_BUTTON_ID) {
            const member = interaction.member;
            if (member.roles.cache.has(CONFIG.SNAP_ROLE_ID)) {
                await member.roles.remove(CONFIG.SNAP_ROLE_ID).catch(() => {});
                return interaction.reply({ content: '👻 Snapchat Ping **uitgezet**.', flags: MessageFlags.Ephemeral });
            } else {
                await member.roles.add(CONFIG.SNAP_ROLE_ID).catch(() => {});
                await sendLog(interaction.guild, CONFIG.SNAP_LOG_ID, {
                    title: '👻 Snapchat Ping aan',
                    description: `**Gebruiker:** ${interaction.user.tag} (\`${interaction.user.id}\`)`,
                    color: PURPLE.main, thumbnail: interaction.user.displayAvatarURL({ dynamic: true, size: 128 })
                });
                return interaction.reply({ content: '👻 Snapchat Ping **aangezet**.', flags: MessageFlags.Ephemeral });
            }
        }

        // Custom role panel
        if (id === 'cr_add') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            const modal = new ModalBuilder().setCustomId('cr_modal_add').setTitle('Rol toevoegen');
            const input = new TextInputBuilder().setCustomId('cr_name').setLabel('Naam van de rol').setStyle(TextInputStyle.Short).setMaxLength(50).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (id === 'cr_remove') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            if (customRoles.length === 0) return interaction.reply({ content: 'Geen rollen.', flags: MessageFlags.Ephemeral });
            const select = new StringSelectMenuBuilder().setCustomId('cr_select_remove').setPlaceholder('Kies een rol').addOptions(customRoles.slice(0, 25).map(c => ({ label: c.name, value: c.roleId })));
            return interaction.reply({ content: 'Kies een rol om te verwijderen:', components: [new ActionRowBuilder().addComponents(select)], flags: MessageFlags.Ephemeral });
        }
        if (id === 'cr_rename') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            if (customRoles.length === 0) return interaction.reply({ content: 'Geen rollen.', flags: MessageFlags.Ephemeral });
            const select = new StringSelectMenuBuilder().setCustomId('cr_select_rename').setPlaceholder('Kies een rol').addOptions(customRoles.slice(0, 25).map(c => ({ label: c.name, value: c.roleId })));
            return interaction.reply({ content: 'Kies een rol om te hernoemen:', components: [new ActionRowBuilder().addComponents(select)], flags: MessageFlags.Ephemeral });
        }
        if (id === 'cr_up' || id === 'cr_down') {
            if (!isCustomRoleManager(interaction)) return interaction.reply({ content: 'Geen toestemming.', flags: MessageFlags.Ephemeral });
            if (customRoles.length < 2) return interaction.reply({ content: 'Niet genoeg rollen.', flags: MessageFlags.Ephemeral });
            const dir = id === 'cr_up' ? 'up' : 'down';
            const select = new StringSelectMenuBuilder().setCustomId('cr_select_move').setPlaceholder('Kies een rol').addOptions(customRoles.slice(0, 25).map(c => ({ label: c.name, value: `${c.roleId}:${dir}` })));
            return interaction.reply({ content: `Kies een rol om ${dir === 'up' ? 'omhoog' : 'omlaag'} te verplaatsen:`, components: [new ActionRowBuilder().addComponents(select)], flags: MessageFlags.Ephemeral });
        }

        // Giveaway
        if (id.startsWith('gw_join_') || id.startsWith('gw_reroll_')) return handleGiveawayButton(interaction);

        // Call panel
        if (id === 'call_open_public' || id === 'call_open_private') {
            const isPrivate = id === 'call_open_private';
            const modal = new ModalBuilder().setCustomId(isPrivate ? 'call_modal_private' : 'call_modal_public').setTitle(isPrivate ? 'Privé call' : 'Openbare call');
            const input = new TextInputBuilder().setCustomId('call_name').setLabel('Naam van de call').setStyle(TextInputStyle.Short).setMaxLength(50).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(input));
            return interaction.showModal(modal);
        }
        if (id === 'call_office_panel') {
            let own = null;
            for (const [cid, c] of activeCalls.entries()) if (c.ownerId === interaction.user.id) { own = cid; break; }
            if (!own) return interaction.reply({ content: 'Je hebt geen actieve call.', flags: MessageFlags.Ephemeral });
            const call = activeCalls.get(own);
            return interaction.reply({ ...buildCallInfoMessage(own, call.ownerId, call.isPrivate), flags: MessageFlags.Ephemeral });
        }
        if (id.startsWith('call_allow_')) {
            const channelId = id.replace('call_allow_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const select = new UserSelectMenuBuilder().setCustomId(`call_allow_select_${channelId}`).setPlaceholder('Kies een gebruiker').setMaxValues(1);
            return interaction.reply({ content: 'Kies wie je wil toelaten:', components: [new ActionRowBuilder().addComponents(select)], flags: MessageFlags.Ephemeral });
        }
        if (id.startsWith('call_remove_')) {
            const channelId = id.replace('call_remove_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const select = new UserSelectMenuBuilder().setCustomId(`call_remove_select_${channelId}`).setPlaceholder('Kies een gebruiker').setMaxValues(1);
            return interaction.reply({ content: 'Kies wie je wil verwijderen:', components: [new ActionRowBuilder().addComponents(select)], flags: MessageFlags.Ephemeral });
        }
        if (id.startsWith('call_hide_')) {
            return interaction.reply({ content: '🙈 Bericht verborgen.', flags: MessageFlags.Ephemeral }).then(() => interaction.deleteReply().catch(() => {})).catch(() => {});
        }
        if (id.startsWith('call_delete_')) {
            const channelId = id.replace('call_delete_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id && !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (channel) await channel.delete('Verwijderd door eigenaar').catch(() => {});
            activeCalls.delete(channelId); callAllowed.delete(channelId); callInfoMessages.delete(channelId);
            return interaction.reply({ content: '✅ Call verwijderd.', flags: MessageFlags.Ephemeral });
        }
        return;
    }

    if (interaction.isUserSelectMenu()) {
        if (interaction.customId.startsWith('call_allow_select_')) {
            const channelId = interaction.customId.replace('call_allow_select_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const userId = interaction.values[0];
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (!channel) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            await channel.permissionOverwrites.edit(userId, { ViewChannel: true, Connect: true }).catch(() => {});
            const allowed = callAllowed.get(channelId) || new Set();
            allowed.add(userId);
            callAllowed.set(channelId, allowed);
            await updateCallControlMessage(channelId, call.ownerId, call.isPrivate);
            return interaction.update({ content: `✅ <@${userId}> toegevoegd.`, components: [] });
        }
        if (interaction.customId.startsWith('call_remove_select_')) {
            const channelId = interaction.customId.replace('call_remove_select_', '');
            const call = activeCalls.get(channelId);
            if (!call) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            if (call.ownerId !== interaction.user.id) return interaction.reply({ content: 'Alleen de eigenaar kan dit.', flags: MessageFlags.Ephemeral });
            const userId = interaction.values[0];
            if (userId === call.ownerId) return interaction.reply({ content: 'Je kan de eigenaar niet verwijderen.', flags: MessageFlags.Ephemeral });
            const channel = await client.channels.fetch(channelId).catch(() => null);
            if (!channel) return interaction.reply({ content: 'Call bestaat niet meer.', flags: MessageFlags.Ephemeral });
            await channel.permissionOverwrites.delete(userId).catch(() => {});
            const member = await interaction.guild.members.fetch(userId).catch(() => null);
            if (member && member.voice.channelId === channelId) await member.voice.disconnect().catch(() => {});
            const allowed = callAllowed.get(channelId) || new Set();
            allowed.delete(userId);
            callAllowed.set(channelId, allowed);
            await updateCallControlMessage(channelId, call.ownerId, call.isPrivate);
            return interaction.update({ content: `✅ <@${userId}> verwijderd.`, components: [] });
        }
        return;
    }
});

client.login(CONFIG.TOKEN).catch(err => console.error('Login fout:', err.message));
