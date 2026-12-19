import type { ClothsyProvider, TryOnInput, TryOnJob } from "./types";

/**
 * Integration boundary for the official Clothsy API.
 *
 * The official quick-start URL was reachable from the hackathon page but its
 * documentation host did not return readable content in this environment.
 * Keep the wire format here, not in the UI, and complete it against the
 * documentation / SDK before sending any paid requests.
 */
export class ClothsyProviderPending implements ClothsyProvider {
  async createTryOn(_input: TryOnInput): Promise<TryOnJob> {
    throw new Error(
      "The Clothsy provider adapter is not wired to the verified API contract yet.",
    );
  }

  async getTryOn(_id: string): Promise<TryOnJob> {
    throw new Error(
      "The Clothsy polling adapter is not wired to the verified API contract yet.",
    );
  }
}

export function getClothsyProvider(): ClothsyProvider {
  if (!process.env.CLOTHSY_API_KEY) {
    throw new Error("CLOTHSY_API_KEY is not configured.");
  }
  return new ClothsyProviderPending();
}
