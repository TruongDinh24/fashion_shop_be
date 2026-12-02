export interface AdminSportView {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  /** Products of any status linked to this sport. */
  readonly productCount: number;
  readonly createdAt: Date;
}
