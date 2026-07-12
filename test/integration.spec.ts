import assert from 'node:assert/strict'
import { test } from 'node:test'
import Fastify from 'fastify'
import { nanoid } from 'nanoid'
import { YdbDataType, YdbModel, type YdbSchemaType } from 'ydb-orm'

import { YdbFastify } from '../index.js'

const tableName = 'test'

type TestModelFields = {
  id: string
  value: string
}

class TestModel extends YdbModel<TestModelFields> {
  static override schema: YdbSchemaType = {
    field: {
      id: YdbDataType.ascii,
      value: YdbDataType.string,
    },
    option: {
      tableName,
    },
  }

  constructor(fields: Partial<TestModelFields> = {}) {
    super(fields)

    this.id = fields.id || nanoid()
    this.value = fields.value || ''
  }
}

// biome-ignore lint/correctness/noUnusedVariables: declaration merging supplies model fields
interface TestModel extends TestModelFields {}

test('registers typed models and uses them through Fastify', {
  timeout: 120_000,
}, async () => {
  const app = Fastify()
  let pluginReady = false
  const connection = process.env.YDB_CONNECTION_STRING
    ? { connectionString: process.env.YDB_CONNECTION_STRING }
    : {
        endpoint: process.env.YDB_ENDPOINT || 'grpc://localhost:2136',
        database: process.env.YDB_DATABASE || '/local',
      }

  try {
    await app.register(YdbFastify, {
      ...connection,
      models: { TestModel },
      sync: true,
      timeout: Number(process.env.YDB_TEST_TIMEOUT || 30_000),
    })
    pluginReady = true

    assert.equal(app.db.model.TestModel, TestModel)

    const record = await TestModel.create({ value: 'created' })
    const found = await TestModel.findByPk(record.id)

    assert.ok(found)
    assert.equal(found.id, record.id)
    assert.equal(found.value, 'created')

    await record.update({ value: 'updated' })
    await record.reload()
    assert.equal(record.value, 'updated')
  } finally {
    if (pluginReady) {
      await TestModel.drop().catch(() => undefined)
    }
    await app.close()
  }
})
