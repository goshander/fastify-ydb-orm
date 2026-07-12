import type { YdbModelsObjectType, YdbOptionType } from 'ydb-orm'

export type YdbFastifyOptionsType<
  TModels extends YdbModelsObjectType = YdbModelsObjectType,
> = Omit<YdbOptionType<TModels>, 'logger'> & {
  sync?: boolean
}
