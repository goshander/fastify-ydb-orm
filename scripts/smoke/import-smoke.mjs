import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { Ydb, YdbDataType, YdbFastify, YdbModel } from 'fastify-ydb-orm'
import { nanoid } from 'nanoid'

const tableName = 'test_import'

class TestModelImport extends YdbModel {
  static schema = {
    field: {
      id: YdbDataType.ascii,
      message: YdbDataType.string,
    },
    option: {
      tableName,
    },
  }

  constructor(fields = {}) {
    super(fields)
    this.id = fields.id || nanoid()
    this.message = fields.message || ''
  }
}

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
    models: { TestModelImport },
    sync: true,
    timeout: Number(process.env.YDB_TEST_TIMEOUT || 60_000),
  })
  pluginReady = true

  assert.equal(app.hasDecorator('db'), true)
  assert.equal(app.db, Ydb.db)
  assert.equal(typeof app.db.model.TestModelImport.findByPk, 'function')

  app.get('/smoke/:id', async (request, reply) => {
    const record = await app.db.model.TestModelImport.findByPk(
      request.params.id,
    )

    if (!record) {
      return reply.code(404).send({ ok: false })
    }

    return { ok: true, record: record.toJson() }
  })

  const created = await app.db.model.TestModelImport.create({
    message: 'esm package smoke',
  })
  const response = await app.inject({
    method: 'GET',
    url: `/smoke/${created.id}`,
  })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), {
    ok: true,
    record: {
      id: created.id,
      message: 'esm package smoke',
    },
  })
} finally {
  if (pluginReady) {
    await TestModelImport.drop().catch(() => undefined)
  }
  await app.close()
}
