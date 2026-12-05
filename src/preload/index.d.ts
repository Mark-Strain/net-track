import { NetTrackApi } from '../shared/types'

declare global {
  interface Window {
    api: NetTrackApi
  }
}
