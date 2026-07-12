import Fastify from 'fastify'

import { YdbFastify } from '../index.js'
import { User } from './model.js'

const app = Fastify({ logger: true })

await app.register(YdbFastify, {
  connectionString: process.env.YDB_CONNECTION_STRING,
  meta: process.env.NODE_ENV === 'production',
  models: { User },
  timeout: 4000,
  sync: process.env.YDB_SYNC === 'true',
})

app.get('/users', async () => User.findAll())

await app.listen({ host: '0.0.0.0', port: 3000 })
