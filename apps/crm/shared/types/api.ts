export interface ApiEnvelope<T> {
  request_id?: string
  data: T
}
