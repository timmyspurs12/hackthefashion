export type TryOnInput = {
  personImage: Buffer;
  garmentImage: Buffer;
  garmentTitle?: string;
  consent: true;
  idempotencyKey: string;
  volumeShiftPercent: 2 | 3 | 4;
};

export type TryOnJob = {
  id: string;
  status: "queued" | "processing" | "completed" | "failed";
  resultUrl?: string;
  createdAt?: string;
};

export interface ClothsyProvider {
  createTryOn(input: TryOnInput): Promise<TryOnJob>;
  getTryOn(id: string): Promise<TryOnJob>;
}
