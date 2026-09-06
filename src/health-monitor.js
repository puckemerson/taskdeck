#!/usr/bin/env node
/**
 * health-monitor.js
 * 
 * Polls health check endpoints for all active projects every 30 seconds.
 * Records results in the health_checks table.
 */

import { db, listProjects, getHealthCheck, upsertHealthCheck, recordHealthCheckResult } from './db.js';

const POLL_INTERVAL_MS = 30000; // 30 seconds
const REQUEST_TIMEOUT_MS = 5000; // 5 seconds

async function checkHealth(url) {
  const startTime = Date.now();
  
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Taskdeck-Health-Monitor/1.0' }
    });
    
    clearTimeout(timeout);
    
    const responseTime = Date.now() - startTime;
    const body = await response.json();
    
    // Determine status based on response
    let status = 'unhealthy';
    if (response.ok) {
      status = body.status === 'degraded' ? 'degraded' : 'healthy';
    }
    
    return {
      status,
      responseTimeMs: responseTime,
      error: response.ok ? null : `HTTP ${response.status}`
    };
  } catch (error) {
    const responseTime = Date.now() - startTime;
    return {
      status: 'unhealthy',
      responseTimeMs: responseTime,
      error: error.name === 'AbortError' ? 'Timeout' : error.message
    };
  }
}

async function pollAll() {
  const projects = listProjects({ status: 'active' });
  
  for (const project of projects) {
    if (!project.health_check_url) continue;
    
    console.log(`[${new Date().toISOString()}] Checking ${project.slug}...`);
    
    // Ensure health check record exists
    let healthCheck = getHealthCheck(project.id);
    if (!healthCheck) {
      healthCheck = upsertHealthCheck(project.id, project.health_check_url);
    }
    
    // Perform check
    const result = await checkHealth(project.health_check_url);
    
    // Record result
    recordHealthCheckResult(project.id, result);
    
    const statusEmoji = result.status === 'healthy' ? '✓' : result.status === 'degraded' ? '⚠' : '✗';
    console.log(`  ${statusEmoji} ${result.status} (${result.responseTimeMs}ms)${result.error ? ` - ${result.error}` : ''}`);
  }
}

async function main() {
  console.log('🏥 Health Monitor started');
  console.log(`Polling interval: ${POLL_INTERVAL_MS / 1000}s`);
  console.log(`Request timeout: ${REQUEST_TIMEOUT_MS / 1000}s\n`);
  
  // Initial poll
  await pollAll();
  
  // Poll on interval
  setInterval(async () => {
    try {
      await pollAll();
    } catch (error) {
      console.error('Poll error:', error);
    }
  }, POLL_INTERVAL_MS);
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down health monitor...');
  db.close();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n👋 Shutting down health monitor...');
  db.close();
  process.exit(0);
});

main().catch(error => {
  console.error('Fatal error:', error);
  db.close();
  process.exit(1);
});
