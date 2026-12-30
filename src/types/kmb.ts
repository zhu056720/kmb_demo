export interface RouteVariant {
  route: string
  bound: 'O' | 'I'
  service_type: string
  orig_tc?: string
  dest_tc: string
}

export interface RouteStopItem {
  seq: number
  stop: string
}

export interface StopName {
  stop: string
  name_tc: string
}

export interface EtaItem {
  dir?: 'O' | 'I' | string
  eta_seq: number
  eta: string | null
  rmk_tc: string
  dest_tc: string
}

export interface StopEta {
  seq: number
  minutes: number | null
  rmk: string
  dest: string
}