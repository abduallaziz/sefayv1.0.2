import { apiClient } from '@/lib/api'

export type WashStatus = 'waiting' | 'washing' | 'ready' | 'delivered' | 'cancelled'

export interface QueueSettings {
  queue_enabled: boolean
  manual_assign_enabled: boolean
  manual_assign_roles: string[]
  auto_assign_enabled: boolean
  auto_assign_present_only: boolean
  auto_assign_least_load: boolean
  work_screen_enabled: boolean
  worker_required_before_start: boolean
  max_open_per_worker: number
  tracking_enabled: boolean
  tracking_expiry_hours: number
  stages: QueueStage[]
}

export interface QueueStage {
  key: string
  label_ar: string
  label_en: string
  sort_order: number
  is_active: boolean
}

export interface WorkStation {
  id: string
  branch_id: string
  name: string
  stage_keys: string[]
  is_active: boolean
}

export interface WashJob {
  id: string
  branch_id: string
  order_id: string | null
  customer_id: string | null
  plate: string
  vehicle_size: string | null
  status: WashStatus
  assigned_worker_id: string | null
  worker_name?: string | null
  stage_key?: string | null
  queue_date: string
  queue_number: number
  notes: string | null
  created_at: string
  washing_at: string | null
  ready_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
  ready_notified_at: string | null
}

export interface WashBoard {
  branch_id: string
  date: string
  columns: Record<WashStatus, WashJob[]>
}

export interface CreateWashJobDto {
  branch_id: string
  plate: string
  vehicle_size?: string
  order_id?: string
  assigned_worker_id?: string
  notes?: string
}

export const queueApi = {
  getBoard: (branchId: string, date?: string): Promise<WashBoard> => {
    const q = new URLSearchParams({ branch_id: branchId })
    if (date) q.set('date', date)
    return apiClient.get<WashBoard>(`/wash-queue/board?${q.toString()}`)
  },
  create: (dto: CreateWashJobDto): Promise<WashJob> =>
    apiClient.post<WashJob>('/wash-queue', dto),
  changeStatus: (id: string, status: Exclude<WashStatus, 'waiting'>): Promise<WashJob> =>
    apiClient.patch<WashJob>(`/wash-queue/${id}/status`, { status }),
  /** Links the invoice that billed this job (set once, after the sale succeeded). */
  linkOrder: (id: string, orderId: string): Promise<WashJob> =>
    apiClient.patch<WashJob>(`/wash-queue/${id}/order`, { order_id: orderId }),
  assign: (id: string, workerId: string | null): Promise<WashJob> =>
    apiClient.patch<WashJob>(`/wash-queue/${id}/worker`, { worker_id: workerId }),
  getSettings: (): Promise<QueueSettings> => apiClient.get<QueueSettings>('/wash-queue/settings'),
  updateSettings: (patch: Partial<Omit<QueueSettings, 'stages'>>): Promise<QueueSettings> =>
    apiClient.patch<QueueSettings>('/wash-queue/settings', patch),
  replaceStages: (stages: QueueStage[]): Promise<QueueSettings> =>
    apiClient.put<QueueSettings>('/wash-queue/stages', { stages }),
  listStations: (branchId?: string): Promise<WorkStation[]> =>
    apiClient.get<WorkStation[]>(`/wash-queue/stations${branchId ? `?branch_id=${branchId}` : ''}`),
  createStation: (dto: { branch_id: string; name: string; stage_keys: string[] }): Promise<WorkStation> =>
    apiClient.post<WorkStation>('/wash-queue/stations', dto),
  deleteStation: (id: string): Promise<{ deleted: boolean }> =>
    apiClient.delete<{ deleted: boolean }>(`/wash-queue/stations/${id}`),
}
