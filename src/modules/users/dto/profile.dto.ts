export class ProfileDto {
  id!: string;
  email!: string;
  full_name: string | null = null;
  phone: string | null = null;
  created_at!: string;
}
