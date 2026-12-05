import type { TaskDefinition, TaskObservation, TaskRun } from '../domain/objectives.js';
import type { TaskCompletion } from '../domain/rewards.js';

export interface TaskOffer {
  id: string;
  title: string;
  description: string;
  definition: TaskDefinition;
}

export type TaskOffers = readonly [TaskOffer, TaskOffer, TaskOffer];

export interface TaskOfferSet {
  id: string;
  accountId: string;
  drawnAt: number;
  offers: TaskOffers;
}

export type TaskBoardState =
  | { phase: 'empty' }
  | { phase: 'choosing'; offerSet: TaskOfferSet }
  | { phase: 'active'; offerSetId: string; offer: TaskOffer; run: TaskRun & { completion?: never } }
  | {
      phase: 'completed';
      offerSetId: string;
      offer: TaskOffer;
      run: TaskRun & { completion: TaskCompletion };
    };

/** Draw three distinct, currently eligible offers or report that the pool is too small. */
export interface TaskOfferSource {
  draw(input: { accountId: string; at: number }): Promise<TaskOffers | null>;
}

export type TaskChoiceResult =
  | { kind: 'started'; state: Extract<TaskBoardState, { phase: 'active' }> }
  | { kind: 'stale' | 'unavailable'; state: TaskBoardState };

/** Commands are scoped to an account and the offer set or run that the caller observed. */
export interface TaskBoard {
  read(accountId: string): Promise<TaskBoardState>;
  draw(accountId: string): Promise<TaskBoardState>;
  choose(input: {
    accountId: string;
    offerSetId: string;
    offerId: string;
  }): Promise<TaskChoiceResult>;
  observe(input: {
    accountId: string;
    runId: string;
    observation: TaskObservation;
  }): Promise<TaskBoardState>;
}
