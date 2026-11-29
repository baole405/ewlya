import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} from 'discord.js';
import {
  POINT_CONFIG,
  DEFAULT_POINT_CONFIG,
  CategoryKey,
  updateOptionPoints,
  resetPointConfig,
} from '../services/point-calculator.service';

const CATEGORY_CHOICES = [
  { name: '💎 Crests', value: 'CRESTS' },
  { name: '🏆 Leaderboards (Spex / Ruins 6-16F)', value: 'LB_SPEX' },
  { name: '🏆 Leaderboards (EX2 & Lower)', value: 'LB_EX' },
  { name: '🏆 Leaderboards (Blue / Ruins 1-5F)', value: 'LB_BLUE' },
  { name: '🏆 Leaderboards (Summoner Road)', value: 'LB_SUMMONER_ROAD' },
  { name: '⛏️ Mines', value: 'MINES' },
  { name: '⚔️ Raids', value: 'RAIDS' },
  { name: '🎯 Challenges', value: 'CHALLENGES' },
  { name: "🛠️ SR's EQ", value: 'SR_EQ' },
];

export const data = new SlashCommandBuilder()
  .setName('point-config')
  .setDescription('View and customize reward points for calculator (Admins only)')
  .addSubcommand((sub) =>
    sub
      .setName('view')
      .setDescription('View current point configuration')
      .addStringOption((opt) =>
        opt
          .setName('category')
          .setDescription('Filter by category')
          .setRequired(false)
          .addChoices(...CATEGORY_CHOICES)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('set')
      .setDescription('Set point value for a specific option')
      .addStringOption((opt) =>
        opt
          .setName('category')
          .setDescription('The category to update')
          .setRequired(true)
          .addChoices(...CATEGORY_CHOICES)
      )
      .addStringOption((opt) =>
        opt
          .setName('option')
          .setDescription('The specific mission/rank option')
          .setRequired(true)
          .setAutocomplete(true)
      )
      .addIntegerOption((opt) =>
        opt
          .setName('points')
          .setDescription('New point value (0 or positive number)')
          .setRequired(true)
          .setMinValue(0)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('reset')
      .setDescription('Reset point configuration back to defaults')
      .addStringOption((opt) =>
        opt
          .setName('category')
          .setDescription('Category to reset (leave empty to reset all)')
          .setRequired(false)
          .addChoices(...CATEGORY_CHOICES)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('menu')
      .setDescription('Open interactive Point Configuration Control Panel')
  );

export async function autocomplete(interaction: AutocompleteInteraction) {
  const focusedOption = interaction.options.getFocused(true);
  if (focusedOption.name === 'option') {
    const selectedCategory = interaction.options.getString('category') as CategoryKey;
    const input = focusedOption.value.toLowerCase();

    let candidates: { name: string; value: string }[] = [];

    if (selectedCategory && POINT_CONFIG[selectedCategory]) {
      candidates = POINT_CONFIG[selectedCategory].options.map((opt) => ({
        name: `${opt.label} (${opt.points} pts) [${opt.id}]`,
        value: opt.id,
      }));
    } else {
      // All options across categories
      for (const [catKey, cat] of Object.entries(POINT_CONFIG)) {
        for (const opt of cat.options) {
          candidates.push({
            name: `${cat.label.slice(0, 15)}: ${opt.label} (${opt.points} pts) [${opt.id}]`,
            value: opt.id,
          });
        }
      }
    }

    const filtered = candidates
      .filter((c) => c.name.toLowerCase().includes(input) || c.value.toLowerCase().includes(input))
      .slice(0, 25);

    await interaction.respond(filtered);
  }
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const adminIds = (process.env['ADMIN_IDS'] || '').split(',').map((id) => id.trim()).filter(Boolean);
  if (!adminIds.includes(interaction.user.id)) {
    return interaction.reply({
      content: '❌ You do not have permission to use this command. (Admins only)',
      flags: [MessageFlags.Ephemeral],
    });
  }

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === 'view') {
    const filterCat = interaction.options.getString('category') as CategoryKey | null;
    return handleView(interaction, filterCat);
  }

  if (subcommand === 'set') {
    const catKey = interaction.options.getString('category', true) as CategoryKey;
    const optId = interaction.options.getString('option', true);
    const newPoints = interaction.options.getInteger('points', true);

    const res = await updateOptionPoints(catKey, optId, newPoints, interaction.user.id);
    if (!res.success) {
      return interaction.reply({
        content: `❌ Option \`${optId}\` not found in category \`${catKey}\`.`,
        flags: [MessageFlags.Ephemeral],
      });
    }

    const embed = new EmbedBuilder()
      .setTitle('⚙️ Point Configuration Updated')
      .setColor(0x22c55e)
      .setDescription(
        `Successfully updated **${POINT_CONFIG[catKey]?.label}**:\n` +
        `• **Option:** ${res.option?.label} (\`${optId}\`)\n` +
        `• **Points:** \`${res.oldPoints} pts\` ➡️ **\`${newPoints} pts\`**`
      )
      .setFooter({ text: `Updated by ${interaction.user.tag}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  if (subcommand === 'reset') {
    const filterCat = interaction.options.getString('category') as CategoryKey | null;
    await resetPointConfig(filterCat || undefined, interaction.user.id);

    const embed = new EmbedBuilder()
      .setTitle('🔄 Point Configuration Reset')
      .setColor(0xeab308)
      .setDescription(
        filterCat
          ? `Reset **${DEFAULT_POINT_CONFIG[filterCat]?.label}** back to original default points.`
          : 'Reset **ALL categories** back to original default points.'
      )
      .setFooter({ text: `Reset by ${interaction.user.tag}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  if (subcommand === 'menu') {
    return sendConfigPanel(interaction);
  }
}

export function buildConfigEmbed(filterCat?: CategoryKey | null): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle('⚙️ DarkStar Point Configuration')
    .setColor(0x38bdf8)
    .setDescription('Current point values used for awarding points & calculating leaderboards:')
    .setTimestamp();

  const categoriesToShow = filterCat
    ? [filterCat]
    : (Object.keys(POINT_CONFIG) as CategoryKey[]);

  for (const catKey of categoriesToShow) {
    const cat = POINT_CONFIG[catKey];
    if (!cat) continue;

    const list = cat.options
      .map((opt) => `• \`${opt.id}\`: **${opt.label}** ➔ \`${opt.points} pts\``)
      .join('\n');

    embed.addFields({
      name: cat.label,
      value: list || 'No options',
      inline: false,
    });
  }

  return embed;
}

async function handleView(interaction: ChatInputCommandInteraction, filterCat: CategoryKey | null) {
  const embed = buildConfigEmbed(filterCat);
  return interaction.reply({ embeds: [embed] });
}

export function buildPanelComponents(selectedCat?: CategoryKey | null) {
  const catMenu = new StringSelectMenuBuilder()
    .setCustomId('pcfg_select_cat')
    .setPlaceholder(selectedCat ? `Category: ${POINT_CONFIG[selectedCat]?.label || selectedCat}` : 'Select a Category to configure...')
    .addOptions(
      CATEGORY_CHOICES.map((c) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(c.name)
          .setValue(c.value)
          .setDefault(selectedCat === c.value)
      )
    );

  const row1 = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(catMenu);
  const rows: any[] = [row1];

  if (selectedCat && POINT_CONFIG[selectedCat]) {
    const cat = POINT_CONFIG[selectedCat];
    const optMenu = new StringSelectMenuBuilder()
      .setCustomId(`pcfg_select_opt_${selectedCat}`)
      .setPlaceholder('Select an item to change points...')
      .addOptions(
        cat.options.map((opt) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(`${opt.label} (${opt.points} pts)`)
            .setValue(opt.id)
            .setDescription(`ID: ${opt.id}`)
        )
      );

    const row2 = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(optMenu);

    const row3 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('pcfg_done')
        .setLabel('Done')
        .setStyle(ButtonStyle.Success)
        .setEmoji('✅'),
      new ButtonBuilder()
        .setCustomId(`pcfg_reset_cat_${selectedCat}`)
        .setLabel('Reset to Default')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('🔄'),
      new ButtonBuilder()
        .setCustomId('pcfg_close')
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Danger)
        .setEmoji('❌')
    );

    rows.push(row2, row3);
  } else {
    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId('pcfg_done')
        .setLabel('Done')
        .setStyle(ButtonStyle.Success)
        .setEmoji('✅'),
      new ButtonBuilder()
        .setCustomId('pcfg_reset_all')
        .setLabel('Reset ALL to Defaults')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('🔄'),
      new ButtonBuilder()
        .setCustomId('pcfg_close')
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Danger)
        .setEmoji('❌')
    );
    rows.push(row2);
  }

  return rows;
}

export async function sendConfigPanel(interaction: ChatInputCommandInteraction) {
  const embed = buildConfigEmbed(null);
  const components = buildPanelComponents(null);

  return interaction.reply({
    embeds: [embed],
    components,
    flags: [MessageFlags.Ephemeral],
  });
}
