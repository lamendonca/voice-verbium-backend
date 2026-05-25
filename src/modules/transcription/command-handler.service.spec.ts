import { Test, TestingModule } from '@nestjs/testing';
import { CommandHandlerService } from './command-handler.service';
import { EvolutionClient } from '../whatsapp/evolution.client';
import { SupabaseClientService } from '../../shared/supabase.client';

const INSTANCE = 'my-instance';
const USER_ID = 'user-uuid-123';
const INDIVIDUAL_JID = '5511999990000@s.whatsapp.net';
const GROUP_JID = '120363000000000000@g.us';
const USER_PHONE_JID = INDIVIDUAL_JID;

const makeDbMock = () => {
  const mockUpsert = jest.fn();
  const mockDeleteEqChatJid = jest.fn();
  const mockDeleteEqUserId = jest.fn().mockReturnValue({ eq: mockDeleteEqChatJid });
  const mockDelete = jest.fn().mockReturnValue({ eq: mockDeleteEqUserId });
  const mockFrom = jest.fn().mockReturnValue({
    upsert: mockUpsert,
    delete: mockDelete,
  });

  return { mockFrom, mockUpsert, mockDelete, mockDeleteEqUserId, mockDeleteEqChatJid };
};

describe('CommandHandlerService', () => {
  let service: CommandHandlerService;
  let sendMessage: jest.Mock;
  let db: ReturnType<typeof makeDbMock>;

  beforeEach(async () => {
    sendMessage = jest.fn().mockResolvedValue(undefined);
    db = makeDbMock();
    db.mockUpsert.mockResolvedValue({ error: null });
    db.mockDeleteEqChatJid.mockResolvedValue({ error: null });

    const mockSupabase = { db: undefined as unknown };
    Object.defineProperty(mockSupabase, 'db', { get: () => ({ from: db.mockFrom }) });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommandHandlerService,
        { provide: EvolutionClient, useValue: { sendMessage } },
        { provide: SupabaseClientService, useValue: mockSupabase },
      ],
    }).compile();

    service = module.get<CommandHandlerService>(CommandHandlerService);
  });

  describe('/pausar', () => {
    it('individual chat → upserts paused_chats and sends confirmation', async () => {
      await service.handle(INSTANCE, INDIVIDUAL_JID, USER_ID, '/pausar', USER_PHONE_JID);

      expect(db.mockFrom).toHaveBeenCalledWith('paused_chats');
      expect(db.mockUpsert).toHaveBeenCalledWith(
        { user_id: USER_ID, chat_jid: INDIVIDUAL_JID },
        { onConflict: 'user_id,chat_jid', ignoreDuplicates: true },
      );
      expect(sendMessage).toHaveBeenCalledWith(
        INSTANCE,
        INDIVIDUAL_JID,
        '✓ Transcrição pausada nesta conversa',
      );
    });

    it('group chat → silently returns without DB call or message', async () => {
      await service.handle(INSTANCE, GROUP_JID, USER_ID, '/pausar', USER_PHONE_JID);

      expect(db.mockFrom).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('/ativar', () => {
    it('individual chat → deletes from paused_chats and sends confirmation', async () => {
      await service.handle(INSTANCE, INDIVIDUAL_JID, USER_ID, '/ativar', USER_PHONE_JID);

      expect(db.mockFrom).toHaveBeenCalledWith('paused_chats');
      expect(db.mockDelete).toHaveBeenCalled();
      expect(db.mockDeleteEqUserId).toHaveBeenCalledWith('user_id', USER_ID);
      expect(db.mockDeleteEqChatJid).toHaveBeenCalledWith('chat_jid', INDIVIDUAL_JID);
      expect(sendMessage).toHaveBeenCalledWith(INSTANCE, INDIVIDUAL_JID, '✓ Transcrição reativada');
    });

    it('group chat → silently returns without DB call or message', async () => {
      await service.handle(INSTANCE, GROUP_JID, USER_ID, '/ativar', USER_PHONE_JID);

      expect(db.mockFrom).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('/menu', () => {
    it('remoteJid === userPhoneJid → sends menu message', async () => {
      await service.handle(INSTANCE, USER_PHONE_JID, USER_ID, '/menu', USER_PHONE_JID);

      expect(sendMessage).toHaveBeenCalledWith(
        INSTANCE,
        USER_PHONE_JID,
        expect.stringContaining('/pausar'),
      );
    });

    it('remoteJid !== userPhoneJid → does nothing', async () => {
      const otherJid = '5521888880000@s.whatsapp.net';
      await service.handle(INSTANCE, otherJid, USER_ID, '/menu', USER_PHONE_JID);

      expect(sendMessage).not.toHaveBeenCalled();
      expect(db.mockFrom).not.toHaveBeenCalled();
    });
  });

  describe('/ajuda', () => {
    it('remoteJid === userPhoneJid → sends menu message (same as /menu)', async () => {
      await service.handle(INSTANCE, USER_PHONE_JID, USER_ID, '/ajuda', USER_PHONE_JID);

      expect(sendMessage).toHaveBeenCalledWith(
        INSTANCE,
        USER_PHONE_JID,
        expect.stringContaining('/pausar'),
      );
    });
  });

  describe('unknown command', () => {
    it('does nothing for unrecognized text', async () => {
      await service.handle(INSTANCE, INDIVIDUAL_JID, USER_ID, '/unknown', USER_PHONE_JID);

      expect(db.mockFrom).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });
});
