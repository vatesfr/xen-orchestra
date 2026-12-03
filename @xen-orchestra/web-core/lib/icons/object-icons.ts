import { slash } from '@core/icons/custom-icons.ts'
import { statusIcons } from '@core/icons/status-icons.ts'
import { defineIcon, type IconSingleConfig } from '@core/packages/icon'
import { defineIconPack } from '@core/packages/icon/define-icon-pack.ts'
import { faKubernetes } from '@fortawesome/free-brands-svg-icons'
import { faFolderOpen } from '@fortawesome/free-regular-svg-icons'
import {
  faArchive,
  faArrowLeft,
  faBarsProgress,
  faBoxesStacked,
  faCamera,
  faCircle,
  faCircleNodes,
  faCircleNotch,
  faCity,
  faClock,
  faDatabase,
  faDesktop,
  faHdd,
  faMapPin,
  faNetworkWired,
  faPaperclip,
  faPlay,
  faPuzzlePiece,
  faSatellite,
  faServer,
  faUserCircle,
  faUsers,
  faWindowMaximize,
  faXRay,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons'

function constructCircleStatus(status: keyof typeof statusIcons): any {
  return [
    {
      icon: faCircle,
      color: 'var(--color-neutral-background-primary)',
      translate: [7, 5.5],
      size: 13,
    },
    {
      icon: statusIcons[status],
      translate: [7, 5.5],
      size: 10,
    },
  ]
}

function constructIcon(icon: IconDefinition): IconSingleConfig {
  return {
    icon,
    color: 'var(--color-neutral-txt-primary)',
  }
}

const runningNeutral = defineIcon([
  {
    icon: faCircle,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: 13,
  },
  {
    icon: faCircle,
    color: 'var(--color-neutral-txt-primary)',
    translate: [7, 5.5],
    size: 10,
  },
  {
    icon: faPlay,
    color: 'var(--color-neutral-background-primary)',
    translate: [7.5, 5.5],
    size: 5,
  },
])

const busy = defineIcon([
  {
    icon: faCircle,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: 13,
  },
  {
    icon: faCircleNotch,
    color: 'var(--color-brand-item-base)',
    translate: [7, 5.5],
    size: 10,
    spin: 1,
  },
])

const arrowLeft = defineIcon([
  {
    icon: faCircle,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: 13,
  },
  {
    icon: faCircle,
    color: 'var(--color-neutral-txt-primary)',
    translate: [7, 5.5],
    size: 10,
  },
  {
    icon: faArrowLeft,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: [6, 6.5],
  },
])

const schedule = defineIcon([
  {
    icon: faCircle,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: 13,
  },
  {
    icon: faClock,
    color: 'var(--color-neutral-txt-primary)',
    translate: [7, 5.5],
    size: 10,
  },
])

const camera = defineIcon([
  {
    icon: faCircle,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: 13,
  },
  {
    icon: faCamera,
    color: 'var(--color-neutral-txt-primary)',
    translate: [7, 5.5],
    size: 10,
  },
])

const desktop = defineIcon([
  {
    icon: faCircle,
    color: 'var(--color-neutral-background-primary)',
    translate: [7, 5.5],
    size: 13,
  },
  {
    icon: faDesktop,
    color: 'var(--color-neutral-txt-primary)',
    translate: [7, 5.5],
    size: 9,
  },
])

export const objectIcons = defineIconPack({
  instance: constructIcon(faSatellite),
  pool: constructIcon(faCity),
  'pool:unknown': [
    {
      icon: faCity,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  host: constructIcon(faServer),
  'host:unknown': [
    {
      icon: faServer,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  'host:running': [constructIcon(faServer), ...constructCircleStatus('running-circle')],
  'host:disabled': [constructIcon(faServer), ...constructCircleStatus('host-disabled-circle')],
  'host:warning': [constructIcon(faServer), ...constructCircleStatus('warning-circle')],
  'host:halted': [constructIcon(faServer), ...constructCircleStatus('halted-circle')],
  'host:busy': [constructIcon(faServer), { icon: busy }],
  vm: constructIcon(faDesktop),
  'vm:unknown': [
    {
      icon: faDesktop,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  'vm:running': [constructIcon(faDesktop), ...constructCircleStatus('running-circle')],
  'vm:paused': [constructIcon(faDesktop), ...constructCircleStatus('paused-circle')],
  'vm:suspended': [constructIcon(faDesktop), ...constructCircleStatus('suspended-circle')],
  'vm:warning': [constructIcon(faDesktop), ...constructCircleStatus('warning-circle')],
  'vm:halted': [constructIcon(faDesktop), ...constructCircleStatus('halted-circle')],
  'vm:busy': [constructIcon(faDesktop), { icon: busy }],
  'vm-snapshot': [
    constructIcon(faDesktop),
    {
      icon: camera,
    },
  ],
  sr: constructIcon(faDatabase),
  'sr:unknown': [
    {
      icon: faDatabase,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  'sr:connected': [constructIcon(faDatabase), ...constructCircleStatus('success-circle')],
  'sr:disabled': [constructIcon(faDatabase), ...constructCircleStatus('disabled')],
  'sr:partially-connected': [constructIcon(faDatabase), ...constructCircleStatus('warning-circle')],
  'sr:disconnected': [constructIcon(faDatabase), ...constructCircleStatus('danger-circle')],
  'sr:busy': [constructIcon(faDatabase), { icon: busy }],
  vdi: constructIcon(faHdd),
  'vdi:unknown': [
    {
      icon: faHdd,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  'vdi:attached': [constructIcon(faHdd), ...constructCircleStatus('success-circle')],
  'vdi:disabled': [constructIcon(faHdd), ...constructCircleStatus('disabled')],
  'vdi:warning': [constructIcon(faHdd), ...constructCircleStatus('warning-circle')],
  'vdi:detached': [constructIcon(faHdd), ...constructCircleStatus('danger-circle')],
  'vdi:busy': [constructIcon(faHdd), { icon: busy }],
  'vdi-snapshot': [
    constructIcon(faHdd),
    {
      icon: camera,
    },
  ],
  vif: [
    {
      icon: faMapPin,
      color: 'var(--color-neutral-txt-primary)',
    },
    {
      icon: faCircle,
      color: 'var(--color-neutral-txt-primary)',
      translate: [0, -4],
      size: 12,
    },
    {
      icon: faCircle,
      color: 'var(--color-neutral-background-primary)',
      translate: [0, -4],
      size: 8,
    },
  ],
  network: constructIcon(faNetworkWired),
  'network:unknown': [
    {
      icon: faNetworkWired,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  'network:connected': [constructIcon(faNetworkWired), ...constructCircleStatus('success-circle')],
  'network:partially-connected': [constructIcon(faNetworkWired), ...constructCircleStatus('warning-circle')],
  'network:disconnected': [constructIcon(faNetworkWired), ...constructCircleStatus('danger-circle')],
  'network:busy': [constructIcon(faNetworkWired), { icon: busy }],
  br: constructIcon(faBoxesStacked),
  'br:unknown': [
    {
      icon: faBoxesStacked,
      color: 'var(--color-neutral-txt-secondary)',
    },
    {
      icon: slash,
      color: 'var(--color-neutral-txt-secondary)',
    },
  ],
  'br:connected': [constructIcon(faBoxesStacked), ...constructCircleStatus('success-circle')],
  'br:disabled': [constructIcon(faBoxesStacked), ...constructCircleStatus('disabled')],
  'br:warning': [constructIcon(faBoxesStacked), ...constructCircleStatus('warning-circle')],
  'br:disconnected': [constructIcon(faBoxesStacked), ...constructCircleStatus('danger-circle')],
  'br:busy': [constructIcon(faBoxesStacked), { icon: busy }],
  'backup-archive': constructIcon(faArchive),
  'backup-archive-item': [
    constructIcon(faArchive),
    {
      icon: desktop,
    },
  ],
  'backup-job': [
    constructIcon(faArchive),
    {
      icon: arrowLeft,
    },
  ],
  'backup-schedule': [
    constructIcon(faArchive),
    {
      icon: schedule,
    },
  ],
  'backup-run': [
    constructIcon(faArchive),
    {
      icon: runningNeutral,
    },
  ],
  plugin: constructIcon(faPuzzlePiece),
  proxy: constructIcon(faCircleNodes),
  'proxy:connected': [constructIcon(faCircleNodes), ...constructCircleStatus('success-circle')],
  'proxy:disconnected': [constructIcon(faCircleNodes), ...constructCircleStatus('danger-circle')],
  task: constructIcon(faBarsProgress),
  template: constructIcon(faWindowMaximize),
  account: constructIcon(faUserCircle),
  // on our version of fa, faUsers icon is reversed compared to the version of fa on fa website
  organization: constructIcon(faUsers),
  file: constructIcon(faPaperclip),
  'file:success': [constructIcon(faPaperclip), ...constructCircleStatus('success-circle')],
  'file:error': [constructIcon(faPaperclip), ...constructCircleStatus('danger-circle')],
  kubernetes: constructIcon(faKubernetes),
  'kubernetes-cluster': constructIcon(faKubernetes),
  'kubernetes-cluster:paused': [constructIcon(faKubernetes), ...constructCircleStatus('paused-circle')],
  'kubernetes-cluster:busy': [constructIcon(faKubernetes), { icon: busy }],
  'kubernetes-node': constructIcon(faDesktop),
  'kubernetes-node:paused': [constructIcon(faDesktop), ...constructCircleStatus('paused-circle')],
  'kubernetes-node:cordoned': [constructIcon(faDesktop), ...constructCircleStatus('host-disabled-circle')],
  'kubernetes-node:busy': [constructIcon(faDesktop), { icon: busy }],
  'kubernetes-namespace': constructIcon(faFolderOpen),
  'kubernetes-pod': constructIcon(faXRay),
})
