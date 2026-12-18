import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { prisma } from '../../database/prisma';

export const data = new SlashCommandBuilder()
  .setName('my-points')
  .setDescription('Check your current active season points and submission history (Official members only)');

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

  try {
    const member = await prisma.member.findUnique({
      where: { discordId: interaction.user.id },
    });

    if (!member || member.status !== 'OFFICIAL') {
      return interaction.editReply({
        content: '❌ Only **OFFICIAL** members can use this command.',
      });
    }

    const activeSeason = await prisma.season.findFirst({
      where: { isActive: true },
      orderBy: { startDate: 'desc' },
    });

    if (!activeSeason) {
      return interaction.editReply({
        content: '⚠️ There is currently no active season open.',
      });
    }

    const submissions = await prisma.submission.findMany({
      where: {
        memberId: member.id,
        seasonId: activeSeason.id,
      },
      orderBy: { createdAt: 'desc' },
    });

    const seasonTotal = submissions.reduce((sum, s) => sum + s.points, 0);

    const embed = new EmbedBuilder()
      .setTitle(`📊 My Points — ${activeSeason.name}`)
      .setColor(0x8b5cf6)
      .setAuthor({
        name: member.nickname || member.ign,
        iconURL: interaction.user.displayAvatarURL({ size: 128 }),
      })
      .addFields(
        { name: '🏆 Season Total', value: `**+${seasonTotal} pts**`, inline: true },
        { name: '📝 Submissions', value: `**${submissions.length}** entries`, inline: true },
        { name: '📅 Active Season', value: activeSeason.name, inline: true },
      )
      .setTimestamp();

    if (submissions.length === 0) {
      embed.setDescription('You have no recorded submissions in this season yet.');
    } else {
      const recentLines = submissions.slice(0, 15).map((s) => {
        const ptsStr = s.points >= 0 ? `+${s.points}` : `${s.points}`;
        const ts = Math.floor(new Date(s.createdAt).getTime() / 1000);
        return `• **${s.mission}** (\`${ptsStr} pts\`) — <t:${ts}:d>`;
      });

      if (submissions.length > 15) {
        recentLines.push(`*...and ${submissions.length - 15} more entries*`);
      }

      embed.setDescription(recentLines.join('\n'));
    }

    return interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error('❌ Error in /my-points:', error);
    return interaction.editReply({
      content: '❌ Failed to load your points. Please try again later.',
    });
  }
}
