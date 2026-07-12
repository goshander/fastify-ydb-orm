import type { FastifyPluginAsync } from 'fastify'
import fastifyPlugin from 'fastify-plugin'
import { Ydb, type YdbOptionType, type YdbType } from 'ydb-orm'

import type { YdbFastifyOptionsType } from './type.js'

declare module 'fastify' {
  interface FastifyInstance {
    db: YdbType
  }
}

const plugin: FastifyPluginAsync<YdbFastifyOptionsType> = async (
  fastify,
  pluginOptions,
) => {
  const { sync = false, ...options } = pluginOptions
  const db = Ydb.init({
    ...options,
    // fastify intentionally hides pino internals from logger type
    // ydb-orm only consumes the shared logging methods
    logger: fastify.log as unknown as YdbOptionType['logger'],
  })

  try {
    await db.wait(options.timeout)

    if (sync) {
      await db.sync()
    }
  } catch (error) {
    await db.close()
    throw error
  }

  fastify.addHook('onClose', async (instance) => {
    if (instance.db) {
      await instance.db.close()
    }
  })
  fastify.decorate('db', db)
}

export const YdbFastify = fastifyPlugin(plugin, {
  fastify: '5.x',
  name: 'fastify-ydb-orm',
})
