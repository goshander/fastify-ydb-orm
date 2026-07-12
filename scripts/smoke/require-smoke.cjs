const assert = require('node:assert/strict')
const Fastify = require('fastify')
const { nanoid } = require('nanoid')
const { Ydb, YdbDataType, YdbFastify, YdbModel } = require('fastify-ydb-orm')

const tableName = 'test_require'

class TestModelRequire extends YdbModel {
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

const run = async () => {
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
      models: { TestModelRequire },
      sync: true,
      timeout: Number(process.env.YDB_TEST_TIMEOUT || 60_000),
    })
    pluginReady = true

    assert.equal(app.hasDecorator('db'), true)
    assert.equal(app.db, Ydb.db)
    assert.equal(typeof app.db.model.TestModelRequire.findByPk, 'function')

    app.get('/smoke/:id', async (request, reply) => {
      const record = await app.db.model.TestModelRequire.findByPk(
        request.params.id,
      )

      if (!record) {
        return reply.code(404).send({ ok: false })
      }

      return { ok: true, record: record.toJson() }
    })

    const created = await app.db.model.TestModelRequire.create({
      message: 'commonjs package smoke',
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
        message: 'commonjs package smoke',
      },
    })
  } finally {
    if (pluginReady) {
      await TestModelRequire.drop().catch(() => undefined)
    }
    await app.close()
  }
}

run()
