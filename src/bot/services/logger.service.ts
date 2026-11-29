import { Client, EmbedBuilder, TextChannel } from 'discord.js';

export class LoggerService {
  static async logAction(client: Client, title: string, description: string, color: number = 0x64748b, fields: { name: string, value: string }[] = []) {
    const logChannelId = process.env['EWLYA_EDIT_LOGS_ID'];
    
    // Console log for debugging
    console.log(`[LOG] ${title}: ${description}`);
    
    if (!logChannelId) {
      console.warn('⚠️ EWLYA_EDIT_LOGS_ID is not set in .env');
      return;
    }

    try {
      const channel = await client.channels.fetch(logChannelId) as TextChannel;
      if (!channel) {
        console.warn(`⚠️ Could not find log channel with ID: ${logChannelId}`);
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle(title)
        .setDescription(description)
        .setColor(color)
        .addFields(fields)
        .setTimestamp();

      await channel.send({ embeds: [embed] });
    } catch (error) {
      console.error('❌ Failed to send log to Discord:', error);
    }
  }

  static async logPoints(
    client: Client,
    options: {
      memberNickname: string;
      memberDiscordId?: string;
      missionText?: string;
      points?: number;
      items?: Array<{ mission: string; points: number }>;
      seasonName: string;
      adminUsername: string;
      messageUrl?: string;
    }
  ) {
    const logChannelId = process.env['LOG_OF_LB_POINTS_ID'];
    if (!logChannelId) {
      console.warn('⚠️ LOG_OF_LB_POINTS_ID is not set in .env');
      return;
    }

    try {
      const channel = (await client.channels.fetch(logChannelId)) as TextChannel;
      if (!channel) {
        console.warn(`⚠️ Could not find log of lb points channel with ID: ${logChannelId}`);
        return;
      }

      // Calculate total points and formatted mission text
      let totalPoints = options.points || 0;
      let missionDisplay = options.missionText || '';

      if (options.items && options.items.length > 0) {
        totalPoints = options.items.reduce((sum, item) => sum + item.points, 0);

        // Group identical missions (e.g. 2x SR's EQ: Rep -> SR's EQ: Rep (x2))
        const missionMap = new Map<string, { count: number; points: number }>();
        for (const item of options.items) {
          const cur = missionMap.get(item.mission) || { count: 0, points: 0 };
          cur.count += 1;
          cur.points += item.points;
          missionMap.set(item.mission, cur);
        }

        const lines: string[] = [];
        for (const [mission, data] of missionMap.entries()) {
          if (data.count > 1) {
            lines.push(`${mission} (x${data.count})`);
          } else {
            lines.push(mission);
          }
        }
        missionDisplay = lines.join('\n');
      }

      // -------------------------------------------------------------
      // AUTO-MERGE: Check if an existing log for this messageUrl exists
      // -------------------------------------------------------------
      if (options.messageUrl) {
        const recentMessages = await channel.messages.fetch({ limit: 25 }).catch(() => null);
        if (recentMessages) {
          const existingMsg = recentMessages.find((m) => {
            if (m.author.id !== client.user?.id) return false;
            const emb = m.embeds[0];
            if (!emb) return false;
            return (
              emb.url === options.messageUrl ||
              emb.fields?.some((f) => f.name === 'Message Link' && f.value.includes(options.messageUrl!))
            );
          });

          if (existingMsg) {
            const oldEmbed = existingMsg.embeds[0];
            const oldMissionField = oldEmbed.fields.find((f) => f.name === 'Mission/Stage')?.value || '';
            const oldPointsField = oldEmbed.fields.find((f) => f.name === 'Points')?.value || '0';
            const oldPointsNum = parseInt(oldPointsField.replace(/[^0-9\-]/g, ''), 10) || 0;

            const combinedPoints = oldPointsNum + totalPoints;
            const combinedPointsFormatted = combinedPoints >= 0 ? `+${combinedPoints}` : `${combinedPoints}`;

            // Combine missions cleanly without repeating unnecessarily
            let combinedMissions = oldMissionField;
            if (oldMissionField) {
              combinedMissions = `${oldMissionField}\n${missionDisplay}`;
            } else {
              combinedMissions = missionDisplay;
            }

            const updatedFields: { name: string; value: string; inline?: boolean }[] = [
              { name: 'Member', value: options.memberNickname, inline: true },
              { name: 'Mission/Stage', value: combinedMissions, inline: true },
              { name: 'Points', value: combinedPointsFormatted, inline: true },
              { name: 'Message Link', value: `[🔗 Jump to Post](${options.messageUrl})`, inline: true },
              { name: 'Season', value: options.seasonName, inline: false },
            ];

            const now = new Date();
            const formattedDate = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()} ${now.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}`;

            const updatedEmbed = EmbedBuilder.from(oldEmbed)
              .setFields(updatedFields)
              .setColor(combinedPoints < 0 ? 0xef4444 : 0x8b5cf6)
              .setFooter({ text: `Verified by ${options.adminUsername} • ${formattedDate}` });

            await existingMsg.edit({ embeds: [updatedEmbed] });
            console.log(`✅ Merged points log into existing message ${existingMsg.id} for ${options.messageUrl}`);
            return;
          }
        }
      }

      let avatarURL: string | null = null;
      if (options.memberDiscordId) {
        try {
          const user = await client.users.fetch(options.memberDiscordId);
          avatarURL = user.displayAvatarURL({ size: 128 });
        } catch {}
      }

      const isNegative = totalPoints < 0;
      const pointsFormatted = isNegative ? `${totalPoints}` : `+${totalPoints}`;

      const fields: { name: string; value: string; inline?: boolean }[] = [
        { name: 'Member', value: options.memberNickname, inline: true },
        { name: 'Mission/Stage', value: missionDisplay, inline: true },
        { name: 'Points', value: pointsFormatted, inline: true },
      ];

      if (options.messageUrl) {
        fields.push({ name: 'Message Link', value: `[🔗 Jump to Post](${options.messageUrl})`, inline: true });
      }

      fields.push({ name: 'Season', value: options.seasonName, inline: false });

      const embed = new EmbedBuilder()
        .setTitle('📊 Point Log Entry')
        .setColor(isNegative ? 0xef4444 : 0x8b5cf6) // Red for deduction, Purple for grant
        .addFields(fields)
        .setTimestamp();

      if (options.messageUrl) {
        embed.setURL(options.messageUrl);
      }

      if (avatarURL) {
        embed.setAuthor({ name: options.memberNickname, iconURL: avatarURL });
      } else {
        embed.setAuthor({ name: options.memberNickname });
      }

      const now = new Date();
      const formattedDate = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()} ${now.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
      embed.setFooter({ text: `Verified by ${options.adminUsername} • ${formattedDate}` });

      await channel.send({ embeds: [embed] });
    } catch (error) {
      console.error('❌ Failed to send points log to Discord:', error);
    }
  }
}
