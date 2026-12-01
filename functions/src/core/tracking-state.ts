import type { DispatchStatus, TrackingEventStatus } from '../shared/domain';
import { DomainError } from './domain-error';

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * UC-F6: tracking events must be chronologically consistent and may only
 * advance the dispatch through legal courier checkpoints.
 */
export function assertTrackingEventSemantics(
  current: DispatchStatus,
  event: TrackingEventStatus,
  occurredAt: Date,
  previousOccurredAt: Date | null,
  now = new Date(),
): void {
  if (Number.isNaN(occurredAt.getTime())) {
    throw new DomainError('VALIDATION_ERROR', { message: 'occurredAt 不是有效時間' });
  }
  if (occurredAt.getTime() > now.getTime() + MAX_CLOCK_SKEW_MS) {
    throw new DomainError('VALIDATION_ERROR', {
      message: '事件時間不可晚於現在',
      occurredAt: occurredAt.toISOString(),
    });
  }
  if (previousOccurredAt && occurredAt.getTime() < previousOccurredAt.getTime()) {
    throw new DomainError('VALIDATION_ERROR', {
      message: '事件時間不可早於上一筆事件',
      occurredAt: occurredAt.toISOString(),
      previousOccurredAt: previousOccurredAt.toISOString(),
    });
  }
  if (current === 'DELIVERED' || current === 'RETURNED' || current === 'CANCELLED') {
    throw new DomainError('INVALID_STATE', {
      message: '配送單已結束，不可再新增事件',
      currentStatus: current,
    });
  }

  switch (event) {
    case 'PICKED_UP':
      if (current !== 'HANDED_OVER') {
        throw new DomainError('INVALID_STATE', {
          message: '只有已交接的派送單可以回報取件',
          currentStatus: current,
        });
      }
      break;
    case 'OUT_FOR_DELIVERY':
      if (current !== 'IN_TRANSIT') {
        throw new DomainError('INVALID_STATE', {
          message: '只有運送中的派送單可以回報配送中',
          currentStatus: current,
        });
      }
      break;
    case 'AWAITING_PICKUP':
      if (current !== 'IN_TRANSIT') {
        throw new DomainError('INVALID_STATE', {
          message: '只有運送中的派送單可以回報待取件',
          currentStatus: current,
        });
      }
      break;
    case 'DELIVERED':
      if (current !== 'IN_TRANSIT' && current !== 'AWAITING_PICKUP' && current !== 'EXCEPTION') {
        throw new DomainError('INVALID_STATE', {
          message: '只有運送中、待取件或異常的派送單可以回報簽收',
          currentStatus: current,
        });
      }
      break;
    case 'EXCEPTION':
      if (current !== 'IN_TRANSIT' && current !== 'AWAITING_PICKUP') {
        throw new DomainError('INVALID_STATE', {
          message: '只有運送中或待取件的派送單可以回報異常',
          currentStatus: current,
        });
      }
      break;
    case 'RETURNED':
      if (current !== 'EXCEPTION' && current !== 'AWAITING_PICKUP') {
        throw new DomainError('INVALID_STATE', {
          message: '只有異常或待取件的派送單可以回報退回',
          currentStatus: current,
        });
      }
      break;
    case 'IN_TRANSIT':
      if (current !== 'HANDED_OVER' && current !== 'IN_TRANSIT' && current !== 'EXCEPTION') {
        throw new DomainError('INVALID_STATE', {
          message: '目前狀態不可回報運送中',
          currentStatus: current,
        });
      }
      break;
  }
}
