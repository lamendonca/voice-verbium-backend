import { Injectable, Logger } from '@nestjs/common';
import { EvolutionClient } from '../whatsapp/evolution.client';
import { SupabaseClientService } from '../../shared/supabase.client';

const MENU_MESSAGE = `📋 *Comandos disponíveis:*

/pausar — pausa a transcrição nesta conversa
/ativar — reativa a transcrição
/menu ou /ajuda — mostra esta mensagem (no seu privado)`;

@Injectable()
export class CommandHandlerService {
  private readonly logger = new Logger(CommandHandlerService.name);

  constructor(
    private readonly evolutionClient: EvolutionClient,
    private readonly supabase: SupabaseClientService,
  ) {}

  async handle(
    instanceName: string,
    remoteJid: string,
    userId: string,
    text: string,
    userPhoneJid: string,
  ): Promise<void> {
    const command = text.trim();
    const isGroup = remoteJid.endsWith('@g.us');

    if (isGroup) {
      return;
    }

    if (command === '/pausar') {
      const { error } = await this.supabase.db
        .from('paused_chats')
        .upsert(
          { user_id: userId, chat_jid: remoteJid },
          { onConflict: 'user_id,chat_jid', ignoreDuplicates: true },
        );

      if (error) {
        this.logger.error(
          { userId, remoteJid, err: error.message },
          'Failed to insert paused chat',
        );
        return;
      }

      await this.evolutionClient.sendMessage(
        instanceName,
        remoteJid,
        '✓ Transcrição pausada nesta conversa',
      );
      return;
    }

    if (command === '/ativar') {
      const { error } = await this.supabase.db
        .from('paused_chats')
        .delete()
        .eq('user_id', userId)
        .eq('chat_jid', remoteJid);

      if (error) {
        this.logger.error(
          { userId, remoteJid, err: error.message },
          'Failed to delete paused chat',
        );
        return;
      }

      await this.evolutionClient.sendMessage(instanceName, remoteJid, '✓ Transcrição reativada');
      return;
    }

    if (command === '/menu' || command === '/ajuda') {
      if (remoteJid !== userPhoneJid) {
        return;
      }

      await this.evolutionClient.sendMessage(instanceName, remoteJid, MENU_MESSAGE);
      return;
    }
  }
}
