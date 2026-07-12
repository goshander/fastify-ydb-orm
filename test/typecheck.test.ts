import { nanoid } from 'nanoid'
import {
  YdbDataType,
  type YdbFastifyOptionsType,
  YdbModel,
  type YdbSchemaType,
} from '../index.js'

type UserFields = {
  id: string
  name: string
}

class User extends YdbModel<UserFields> {
  static override schema: YdbSchemaType = {
    id: YdbDataType.ascii,
    name: YdbDataType.string,
  }

  constructor(fields: Partial<UserFields> = {}) {
    super(fields)
    this.id = fields.id || nanoid()
    this.name = fields.name || ''
  }
}

// biome-ignore lint/correctness/noUnusedVariables: declaration merging supplies model fields
interface User extends UserFields {}

const models = { User }
const options = {
  connectionString: 'grpc://localhost:2136?database=/local',
  models,
  sync: true,
} satisfies YdbFastifyOptionsType<typeof models>

void options

const invalidOptions: YdbFastifyOptionsType = {
  // @ts-expect-error ydb-orm v3 models must be registered as a named object
  models: [User],
}

void invalidOptions

const legacyOptions: YdbFastifyOptionsType = {
  // @ts-expect-error the v2 singular model option is no longer supported
  model: [User],
}

void legacyOptions

const loggerOptions: YdbFastifyOptionsType = {
  // @ts-expect-error Fastify owns the ORM logger
  logger: console,
}

void loggerOptions
