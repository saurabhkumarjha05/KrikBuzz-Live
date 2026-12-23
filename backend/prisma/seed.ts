// Krikbuzz Live — database seed (Prisma 7 + @prisma/adapter-pg)
// Idempotent: safe to run multiple times. Creates the permanent demo match
// and, only when ADMIN_EMAIL/ADMIN_PASSWORD are configured, an admin user.

import 'dotenv/config'
import bcrypt from 'bcrypt'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client.js'
import { MatchStatus, UserRole } from '../src/generated/prisma/enums.js'

const DEMO_MATCH_ID = 'demo'
const BCRYPT_ROUNDS = 12

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set')
  }

  const adapter = new PrismaPg({ connectionString })
  const prisma = new PrismaClient({ adapter })

  try {
    // --- Demo match (never overwrite an existing live match's data) ---
    const existing = await prisma.match.findUnique({ where: { id: DEMO_MATCH_ID } })
    if (existing) {
      console.log(`Demo match "${DEMO_MATCH_ID}" already exists — left unchanged.`)
    } else {
      await prisma.match.create({
        data: {
          id: DEMO_MATCH_ID,
          teamOne: 'India',
          teamTwo: 'Australia',
          venue: 'Demo Cricket Stadium',
          status: MatchStatus.LIVE,
          oversPerInnings: 20,
          currentInnings: 1,
        },
      })
      console.log(`Created demo match "${DEMO_MATCH_ID}" (India vs Australia).`)
    }

    // --- Admin account (only when explicitly configured) ---
    const adminEmail = process.env.ADMIN_EMAIL
    const adminPassword = process.env.ADMIN_PASSWORD

    if (adminEmail && adminPassword) {
      const hashedPassword = await bcrypt.hash(adminPassword, BCRYPT_ROUNDS)
      const name = adminEmail.split('@')[0] ?? 'Admin'

      await prisma.user.upsert({
        where: { email: adminEmail },
        update: {
          hashedPassword,
          role: UserRole.ADMIN,
        },
        create: {
          email: adminEmail,
          name,
          role: UserRole.ADMIN,
          hashedPassword,
        },
      })
      console.log('Admin account ensured.')
    } else {
      console.log('ADMIN_EMAIL/ADMIN_PASSWORD not configured — skipping admin account.')
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
