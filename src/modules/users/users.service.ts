import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { SupabaseClientService } from '../../shared/supabase.client';
import { ProfileDto } from './dto/profile.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly supabase: SupabaseClientService) {}

  async ensureProfile(userId: string, email: string): Promise<void> {
    const { error } = await this.supabase.db
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .single();

    if (error && error.code === 'PGRST116') {
      await this.supabase.db.from('profiles').insert({ id: userId, email });
    }
  }

  async getProfile(userId: string, email: string): Promise<ProfileDto> {
    await this.ensureProfile(userId, email);

    const { data, error } = await this.supabase.db
      .from('profiles')
      .select('id, email, full_name, phone, created_at')
      .eq('id', userId)
      .single();

    if (error || !data) {
      throw new NotFoundException('Profile not found');
    }

    return data as ProfileDto;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<ProfileDto> {
    const { data, error } = await this.supabase.db
      .from('profiles')
      .update({ ...dto, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select('id, email, full_name, phone, created_at')
      .single();

    if (error || !data) {
      throw new NotFoundException('Profile not found');
    }

    return data as ProfileDto;
  }

  async deleteAccount(userId: string): Promise<void> {
    const { error } = await this.supabase.client.auth.admin.deleteUser(userId);

    if (error) {
      throw new InternalServerErrorException('Failed to delete account');
    }
  }
}
