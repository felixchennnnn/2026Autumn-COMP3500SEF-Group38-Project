import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

/**
 * Callable functions currently return `{ data: ... }` on the server.
 * The Firebase client SDK wraps the return value in `result.data`, so unwrap
 * one extra level when present.
 */
export async function callFunction<TInput, TOutput>(
  name: string,
  input: TInput,
): Promise<TOutput> {
  const fn = httpsCallable<TInput, { data: TOutput }>(functions, name);
  const result = await fn(input);
  const payload = result.data as unknown as { data?: TOutput } & TOutput;
  return (payload.data ?? payload) as TOutput;
}
