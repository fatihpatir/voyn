import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  console.log('Seed: no default users created (security).');
  console.log('Use the app UI to register the first adult account.');
}

main().finally(() => prisma.$disconnect());
