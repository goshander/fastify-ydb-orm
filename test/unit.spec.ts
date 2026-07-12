import assert from 'node:assert/strict'
import { describe, type TestContext, test } from 'node:test'
import Fastify from 'fastify'
import { Ydb, type YdbOptionType, type YdbType } from 'ydb-orm'

import { YdbFastify } from '../index.js'

type MockableYdb = {
  init(options?: YdbOptionType): YdbType
}

const createDb = (t: TestContext) => {
  const wait = t.mock.fn(async () => undefined)
  const sync = t.mock.fn(async () => undefined)
  const close = t.mock.fn(async () => undefined)
  const db = {
    close,
    model: {},
    sync,
    wait,
  } as unknown as YdbType

  return { close, db, sync, wait }
}

describe('YdbFastify', () => {
  test('initializes ydb-orm v3, decorates Fastify and synchronizes models', async (t) => {
    const { close, db, sync, wait } = createDb(t)
    let receivedOptions: YdbOptionType | undefined
    const mockableYdb = Ydb as unknown as MockableYdb

    t.mock.method(mockableYdb, 'init', (options?: YdbOptionType) => {
      receivedOptions = options
      return db
    })

    const models = {}
    const app = Fastify()

    await app.register(YdbFastify, {
      connectionString: 'grpc://localhost:2136?database=/local',
      debug: true,
      models,
      sync: true,
      timeout: 5000,
    })

    assert.equal(app.db, db)
    assert.equal(app.hasDecorator('db'), true)
    assert.equal(
      receivedOptions?.connectionString,
      'grpc://localhost:2136?database=/local',
    )
    assert.equal(receivedOptions?.debug, true)
    assert.equal(receivedOptions?.models, models)
    assert.equal(receivedOptions?.timeout, 5000)
    assert.equal(receivedOptions?.logger, app.log)
    assert.equal('sync' in (receivedOptions || {}), false)
    assert.equal(wait.mock.callCount(), 1)
    assert.deepEqual(wait.mock.calls[0]?.arguments, [5000])
    assert.equal(sync.mock.callCount(), 1)

    await app.close()

    assert.equal(close.mock.callCount(), 1)
  })

  test('does not synchronize unless sync is enabled', async (t) => {
    const { close, db, sync, wait } = createDb(t)
    const mockableYdb = Ydb as unknown as MockableYdb

    t.mock.method(mockableYdb, 'init', () => db)

    const app = Fastify()
    await app.register(YdbFastify, {
      endpoint: 'grpc://localhost:2136',
      database: '/local',
    })

    assert.equal(wait.mock.callCount(), 1)
    assert.deepEqual(wait.mock.calls[0]?.arguments, [undefined])
    assert.equal(sync.mock.callCount(), 0)

    await app.close()

    assert.equal(close.mock.callCount(), 1)
  })

  test('propagates readiness errors and still closes the ORM', async (t) => {
    const { close, db, sync, wait } = createDb(t)
    const mockableYdb = Ydb as unknown as MockableYdb

    wait.mock.mockImplementation(async () => {
      throw new Error('YDB is unavailable')
    })
    t.mock.method(mockableYdb, 'init', () => db)

    const app = Fastify()

    await assert.rejects(async () => {
      await app.register(YdbFastify, {
        connectionString: 'grpc://localhost:2136?database=/local',
        sync: true,
      })
    }, /YDB is unavailable/)

    assert.equal(wait.mock.callCount(), 1)
    assert.equal(sync.mock.callCount(), 0)

    await app.close()

    assert.equal(close.mock.callCount(), 1)
  })
})
