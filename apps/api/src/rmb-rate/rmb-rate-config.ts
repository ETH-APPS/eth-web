import { validateHeaderValue } from 'node:http';
import { Injectable } from '@nestjs/common';

@Injectable()
export class RmbRateClock {
  now() {
    return new Date();
  }
}

export class RmbRateConfig {
  readonly credentials: {
    header: 'x-api-co-id' | 'x-api-key';
    key: string;
  } | null;

  constructor(env: NodeJS.ProcessEnv) {
    const deployment = env.RMB_RATE_DEPLOYMENT_ENV ?? 'development';
    const enabled = env.RMB_RATE_SCHEDULER_ENABLED ?? 'false';
    const header = env.API_CO_ID_AUTH_HEADER ?? 'x-api-co-id';
    if (!['development', 'staging', 'production'].includes(deployment)) {
      throw new Error('Invalid RMB_RATE_DEPLOYMENT_ENV');
    }
    if (enabled !== 'true' && enabled !== 'false') {
      throw new Error('Invalid RMB_RATE_SCHEDULER_ENABLED');
    }
    if (header !== 'x-api-co-id' && header !== 'x-api-key') {
      throw new Error('Invalid API_CO_ID_AUTH_HEADER');
    }
    this.credentials = null;
    if (enabled === 'false') return;
    if (deployment !== 'production') {
      throw new Error('RMB rate scheduler requires production deployment');
    }
    const key = env.API_CO_ID_KEY?.trim();
    if (!key)
      throw new Error('API_CO_ID_KEY is required for the RMB rate scheduler');
    try {
      validateHeaderValue(header, key);
    } catch {
      throw new Error('Invalid API_CO_ID_KEY header value');
    }
    this.credentials = { header, key };
  }
}
