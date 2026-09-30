import { buildProviderModule } from 'inversify-binding-decorators'
import { Container, decorate, injectable } from 'inversify'
import { Controller } from 'tsoa'
import type { XoApp } from '@vates/types/xo-app'

import { RestApi } from '../rest-api/rest-api.mjs'
import { VmService } from '../vms/vm.service.mjs'
import { XoaService } from '../xoa/xoa.service.mjs'
import { HostService } from '../hosts/host.service.mjs'
import { PoolService } from '../pools/pool.service.mjs'
import { AlarmService } from '../alarms/alarm.service.mjs'
import { VdiService } from '../vdis/vdi.service.mjs'
import { BackupJobService } from '../backup-jobs/backup-job.service.mjs'
import { BackupLogService } from '../backup-logs/backup-log.service.mjs'
import { EventService } from '../events/event.service.mjs'
import { NetworkService } from '../networks/network.service.mjs'
import { BackupArchiveService } from '../backup-archives/backup-archive.service.mjs'
import { XoConfigBackupArchiveService } from '../xo-config-backup-archives/xo-config-backup-archive.service.mjs'
import { SrService } from '../srs/sr.service.mjs'
import { LicenseService } from '../licenses/license.service.mjs'
import { BackupRepositoryService } from '../backup-repositories/backup-repository.service.mjs'
import { V2vService } from '../v2v/v2v.service.mjs'
import { UserService } from '../users/user.service.mjs'
import { KubernetesService } from '../kubernetes/kubernetes.service.mjs'
import { KubernetesOpenApiService } from '../kubernetes/kubernetes.openapi.mjs'
import { KubernetesEventService } from '../kubernetes/kubernetes.event.mjs'

const iocContainer = new Container()

export function setupContainer(xoApp: XoApp) {
  decorate(injectable(), Controller)
  iocContainer.load(buildProviderModule())

  if (iocContainer.isBound(RestApi)) {
    iocContainer.unbind(RestApi)
  }

  iocContainer
    .bind(RestApi)
    .toDynamicValue(() => new RestApi(xoApp, iocContainer))
    .inSingletonScope()

  iocContainer
    .bind(XoaService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new XoaService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(VmService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new VmService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(PoolService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new PoolService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(HostService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new HostService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(AlarmService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new AlarmService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(VdiService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new VdiService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(BackupJobService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new BackupJobService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(BackupLogService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new BackupLogService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(EventService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new EventService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(NetworkService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new NetworkService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(BackupArchiveService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new BackupArchiveService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(XoConfigBackupArchiveService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new XoConfigBackupArchiveService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(SrService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new SrService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(LicenseService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new LicenseService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(BackupRepositoryService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new BackupRepositoryService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(V2vService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new V2vService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(UserService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new UserService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(KubernetesService)
    .toDynamicValue(ctx => {
      const restApi = ctx.container.get(RestApi)
      return new KubernetesService(restApi)
    })
    .inSingletonScope()

  iocContainer
    .bind(KubernetesOpenApiService)
    .toDynamicValue(ctx => {
      const kubernetesService = ctx.container.get(KubernetesService)
      return new KubernetesOpenApiService(kubernetesService)
    })
    .inSingletonScope()

  iocContainer
    .bind(KubernetesEventService)
    .toDynamicValue(ctx => {
      const kubernetesService = ctx.container.get(KubernetesService)
      return new KubernetesEventService(kubernetesService)
    })
    .inSingletonScope()
}

export { iocContainer }
