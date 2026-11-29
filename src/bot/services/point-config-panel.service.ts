import {
  StringSelectMenuInteraction,
  ButtonInteraction,
  ModalSubmitInteraction,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  MessageFlags,
} from 'discord.js';
import {
  POINT_CONFIG,
  CategoryKey,
  getOptionById,
  updateOptionPoints,
  resetPointConfig,
} from './point-calculator.service';
import { buildConfigEmbed, buildPanelComponents } from '../commands/point-config';

function isAdmin(userId: string): boolean {
  const adminIds = (process.env['ADMIN_IDS'] || '').split(',').map((id) => id.trim()).filter(Boolean);
  return adminIds.includes(userId);
}

export class PointConfigPanelService {
  static async handleSelectCategory(interaction: StringSelectMenuInteraction) {
    if (!isAdmin(interaction.user.id)) {
      return interaction.reply({ content: '❌ Only admins can configure points.', flags: [MessageFlags.Ephemeral] });
    }

    const catKey = interaction.values[0] as CategoryKey;
    const embed = buildConfigEmbed(catKey);
    const components = buildPanelComponents(catKey);

    return interaction.update({
      embeds: [embed],
      components,
    });
  }

  static async handleSelectOption(interaction: StringSelectMenuInteraction) {
    if (!isAdmin(interaction.user.id)) {
      return interaction.reply({ content: '❌ Only admins can configure points.', flags: [MessageFlags.Ephemeral] });
    }

    const catKey = interaction.customId.replace('pcfg_select_opt_', '') as CategoryKey;
    const optId = interaction.values[0];
    const option = getOptionById(catKey, optId);

    const modal = new ModalBuilder()
      .setCustomId(`pcfg_modal:${catKey}:${optId}`)
      .setTitle(`Set Points: ${option?.label || optId}`.slice(0, 45));

    const pointsInput = new TextInputBuilder()
      .setCustomId('points_input')
      .setLabel(`Points for ${option?.label || optId}`)
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('e.g., 25')
      .setValue(String(option?.points ?? 0))
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(pointsInput));
    return interaction.showModal(modal);
  }

  static async handleModalSubmit(interaction: ModalSubmitInteraction) {
    if (!isAdmin(interaction.user.id)) {
      return interaction.reply({ content: '❌ Only admins can configure points.', flags: [MessageFlags.Ephemeral] });
    }

    const parts = interaction.customId.split(':');
    const catKey = parts[1] as CategoryKey;
    const optId = parts[2];

    const inputVal = interaction.fields.getTextInputValue('points_input').trim();
    const newPoints = parseInt(inputVal, 10);

    if (isNaN(newPoints) || newPoints < 0) {
      return interaction.reply({
        content: '❌ Please enter a valid number (0 or positive).',
        flags: [MessageFlags.Ephemeral],
      });
    }

    const res = await updateOptionPoints(catKey, optId, newPoints, interaction.user.id);
    if (!res.success) {
      return interaction.reply({ content: '❌ Failed to update option.', flags: [MessageFlags.Ephemeral] });
    }

    const embed = buildConfigEmbed(catKey);
    embed.setDescription(`✅ Successfully updated **${res.option?.label}** to **\`${newPoints} pts\`**!`);
    const components = buildPanelComponents(catKey);

    // ModalSubmitInteraction does not have .update(); we use deferUpdate + editReply instead
    await interaction.deferUpdate();
    return interaction.editReply({
      embeds: [embed],
      components,
    });
  }

  static async handleReset(interaction: ButtonInteraction) {
    if (!isAdmin(interaction.user.id)) {
      return interaction.reply({ content: '❌ Only admins can configure points.', flags: [MessageFlags.Ephemeral] });
    }

    let catKey: CategoryKey | null = null;
    if (interaction.customId.startsWith('pcfg_reset_cat_')) {
      catKey = interaction.customId.replace('pcfg_reset_cat_', '') as CategoryKey;
      await resetPointConfig(catKey, interaction.user.id);
    } else if (interaction.customId === 'pcfg_reset_all') {
      await resetPointConfig(undefined, interaction.user.id);
    }

    const embed = buildConfigEmbed(catKey);
    embed.setDescription(
      catKey
        ? `🔄 Reset **${POINT_CONFIG[catKey]?.label || catKey}** back to default points!`
        : '🔄 Reset **ALL categories** back to default points!'
    );
    const components = buildPanelComponents(catKey);

    return interaction.update({
      embeds: [embed],
      components,
    });
  }

  static async handleClose(interaction: ButtonInteraction) {
    try {
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferUpdate();
      }
      await interaction.deleteReply();
    } catch {
      await interaction.update({ content: '⚙️ Configuration panel closed.', components: [], embeds: [] }).catch(() => null);
    }
  }

  static async handleDone(interaction: ButtonInteraction) {
    try {
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferUpdate();
      }
      await interaction.deleteReply();
    } catch {
      await interaction.update({ content: '✅ Point configuration saved!', components: [], embeds: [] }).catch(() => null);
    }
  }
}
