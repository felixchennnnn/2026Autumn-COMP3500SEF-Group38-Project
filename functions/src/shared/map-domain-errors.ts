import { DomainError } from '../core/domain-error';
import { appError } from './app-error';

export async function mapDomainErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof DomainError) {
      throw appError(error.code, error.details);
    }
    throw error;
  }
}
