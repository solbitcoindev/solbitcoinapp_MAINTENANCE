#!/usr/bin/env node

/**
 * Скрипт для запроса тестовых SOL на указанный кошелек
 * Использует официальный Solana faucet API для devnet
 */

import axios from 'axios';
import { Connection, PublicKey } from '@solana/web3.js';

// Конфигурация
const WALLET_ADDRESS = 'GbTpa35i8pKWxdf5snqQTDVmDixmkEyAi8dFD22bMb7F';
const SOLANA_DEVNET_RPC = 'https://api.devnet.solana.com';
const FAUCET_URL = 'https://faucet.solana.com';

// Создаем подключение к Solana devnet
const connection = new Connection(SOLANA_DEVNET_RPC);

/**
 * Проверяет баланс кошелька
 */
async function checkBalance(address) {
  try {
    const publicKey = new PublicKey(address);
    const balance = await connection.getBalance(publicKey);
    const solBalance = balance / 1e9; // Конвертируем lamports в SOL

    console.log(`💰 Баланс кошелька ${address}:`);
    console.log(`   ${balance} lamports`);
    console.log(`   ${solBalance.toFixed(9)} SOL`);

    return { balance, solBalance };
  } catch (error) {
    console.error('❌ Ошибка при проверке баланса:', error.message);
    throw error;
  }
}

/**
 * Запрашивает тестовые SOL через официальный faucet
 */
async function requestTestSol(address) {
  try {
    console.log(`🚰 Запрашиваем тестовые SOL для кошелька: ${address}`);

    const response = await axios.post(FAUCET_URL, {
      address: address,
      network: 'devnet'
    }, {
      headers: {
        'Content-Type': 'application/json'
      },
      timeout: 30000 // 30 секунд таймаут
    });

    console.log('✅ Запрос успешно отправлен!');
    console.log('📋 Ответ faucet:', response.data);

    return response.data;
  } catch (error) {
    console.error('❌ Ошибка при запросе тестовых SOL:', error.message);

    if (error.response) {
      console.error('📋 Статус ответа:', error.response.status);
      console.error('📋 Данные ответа:', error.response.data);
    }

    throw error;
  }
}

/**
 * Запрашивает тестовые SOL через прямой RPC вызов
 */
async function requestTestSolRpc(address) {
  try {
    console.log(`🚰 Пробуем прямой RPC вызов для: ${address}`);

    const publicKey = new PublicKey(address);

    // Используем встроенный метод Solana Web3.js для запроса airdrop
    const signature = await connection.requestAirdrop(publicKey, 1000000000); // 1 SOL в lamports

    console.log('✅ Airdrop запрошен через RPC!');
    console.log('📋 Подпись транзакции:', signature);

    // Ждем подтверждения транзакции
    console.log('⏳ Ждем подтверждения транзакции...');
    await connection.confirmTransaction(signature);

    console.log('✅ Транзакция подтверждена!');

    return { signature, success: true };

  } catch (error) {
    console.error('❌ Ошибка при RPC запросе:', error.message);
    throw error;
  }
}

/**
 * Запрашивает тестовые SOL через альтернативный faucet API
 */
async function requestTestSolAlternative(address) {
  try {
    console.log(`🚰 Пробуем альтернативный faucet для: ${address}`);

    // Попробуем несколько альтернативных API
    const faucetUrls = [
      'https://api.devnet.solana.com',
      'https://faucet-api.solana.com',
      'https://faucet.devnet.solana.com'
    ];

    for (const faucetUrl of faucetUrls) {
      try {
        console.log(`🔗 Пробуем faucet: ${faucetUrl}`);

        const response = await axios.post(`${faucetUrl}/request_airdrop`, {
          address: address,
          amount: 1000000000 // 1 SOL в lamports
        }, {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 15000
        });

        console.log('✅ Успешно через альтернативный API!');
        console.log('📋 Ответ:', response.data);
        return response.data;

      } catch (apiError) {
        console.log(`❌ ${faucetUrl} не сработал:`, apiError.message);
        continue;
      }
    }

    throw new Error('Все альтернативные API не сработали');

  } catch (error) {
    console.error('❌ Ошибка при запросе через альтернативные API:', error.message);
    throw error;
  }
}

/**
 * Запрашивает тестовые SOL через Solana CLI команду (если доступна)
 */
async function requestTestSolCli(address) {
  try {
    console.log(`🔧 Пробуем через Solana CLI для: ${address}`);

    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    // Проверяем, установлен ли Solana CLI
    try {
      await execAsync('solana --version');
      console.log('✅ Solana CLI найден');
    } catch (cliError) {
      throw new Error('Solana CLI не установлен');
    }

    // Запрашиваем airdrop через CLI
    const airdropCommand = `solana airdrop 1 ${address} --url devnet`;
    console.log('🔧 Выполняем команду:', airdropCommand);

    const { stdout, stderr } = await execAsync(airdropCommand);

    if (stderr) {
      console.error('⚠️ Ошибки CLI:', stderr);
    }

    console.log('📋 Результат CLI:', stdout);

    return { success: true, output: stdout };

  } catch (error) {
    console.error('❌ Ошибка при использовании Solana CLI:', error.message);
    throw error;
  }
}

/**
 * Альтернативный метод через curl (если API не работает)
 */
async function requestTestSolCurl(address) {
  try {
    console.log(`🔄 Пробуем альтернативный метод через curl для: ${address}`);

    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    const curlCommand = `curl -X POST -H "Content-Type: application/json" -d '{"address":"${address}","network":"devnet"}' ${FAUCET_URL}`;

    console.log('🔧 Выполняем команду:', curlCommand);

    const { stdout, stderr } = await execAsync(curlCommand);

    if (stderr) {
      console.error('⚠️ Ошибки curl:', stderr);
    }

    console.log('📋 Результат curl:', stdout);

    return JSON.parse(stdout);
  } catch (error) {
    console.error('❌ Ошибка при выполнении curl:', error.message);
    throw error;
  }
}

/**
 * Основная функция
 */
async function main() {
  try {
    console.log('🎯 === ЗАПРОС ТЕСТОВЫХ SOL ===');
    console.log(`📍 Кошелек: ${WALLET_ADDRESS}`);
    console.log(`🌐 Сеть: Solana Devnet`);
    console.log(`🔗 RPC: ${SOLANA_DEVNET_RPC}`);
    console.log(`🚰 Faucet: ${FAUCET_URL}`);
    console.log('');

    // Проверяем текущий баланс
    console.log('📊 Проверяем текущий баланс...');
    await checkBalance(WALLET_ADDRESS);
    console.log('');

    // Запрашиваем тестовые SOL
    console.log('🚰 Запрашиваем тестовые SOL...');
    let success = false;

    // Метод 1: Solana CLI (самый надежный)
    try {
      await requestTestSolCli(WALLET_ADDRESS);
      success = true;
    } catch (cliError) {
      console.log('⚠️ Solana CLI не сработал, пробуем RPC...');
    }

    // Метод 2: Прямой RPC вызов
    if (!success) {
      try {
        await requestTestSolRpc(WALLET_ADDRESS);
        success = true;
      } catch (rpcError) {
        console.log('⚠️ RPC метод не сработал, пробуем другие методы...');
      }
    }

    // Метод 3: Официальный faucet API
    if (!success) {
      try {
        await requestTestSol(WALLET_ADDRESS);
        success = true;
      } catch (apiError) {
        console.log('⚠️ Основной API не сработал, пробуем альтернативные методы...');
      }
    }

    // Метод 4: Альтернативные faucet API
    if (!success) {
      try {
        await requestTestSolAlternative(WALLET_ADDRESS);
        success = true;
      } catch (altError) {
        console.log('⚠️ Альтернативные API не сработали, пробуем curl...');
      }
    }

    // Метод 5: Curl
    if (!success) {
      try {
        await requestTestSolCurl(WALLET_ADDRESS);
        success = true;
      } catch (curlError) {
        console.log('❌ Все методы не сработали');
        throw new Error('Не удалось получить тестовые SOL ни одним из методов');
      }
    }

    console.log('');
    console.log('⏳ Ждем 5 секунд для обработки транзакции...');
    await new Promise(resolve => setTimeout(resolve, 5000));

    // Проверяем баланс после запроса
    console.log('📊 Проверяем баланс после запроса...');
    await checkBalance(WALLET_ADDRESS);

    console.log('');
    console.log('✅ === ЗАПРОС ЗАВЕРШЕН ===');

  } catch (error) {
    console.error('');
    console.error('💥 === ОШИБКА ===');
    console.error('❌ Произошла ошибка:', error.message);
    console.error('');
    console.error('🔧 Возможные решения:');
    console.error('   1. Проверьте правильность адреса кошелька');
    console.error('   2. Убедитесь, что у вас есть интернет-соединение');
    console.error('   3. Попробуйте позже - faucet может быть временно недоступен');
    console.error('   4. Проверьте лимиты faucet (обычно 1-2 SOL в день)');
    console.error('');
    process.exit(1);
  }
}

// Запускаем скрипт
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { requestTestSol, checkBalance, WALLET_ADDRESS };
