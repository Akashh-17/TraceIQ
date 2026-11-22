import { api } from './axios';

export interface Workspace {
  name: string;
  timeZone: string;
}

export const workspaceApi = {
  get: (): Promise<Workspace> =>
    api.get('/api/v1/workspace').then(r => r.data.data),

  updateTimeZone: (timeZone: string): Promise<Workspace> =>
    api.patch('/api/v1/workspace', { timeZone }).then(r => r.data.data),
};
