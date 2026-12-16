import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ensureDbReady,
  hybridYouTube,
  resetDbForTesting,
} from '@content-lab/core';

async function testMcpStdio(mcpEntry: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mcpEntry], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdoutBuf = '';
    let resolved = false;
    const timeout = setTimeout(() => {
      child.stdin.destroy();
      child.kill();
      reject(new Error('MCP server timed out waiting for tools/list response'));
    }, 15_000);

    child.stdin.on('error', () => {
      // Ignore EPIPE during teardown
    });

    child.stdout.on('data', (chunk) => {
      if (resolved) return;
      stdoutBuf += chunk.toString();
      const parts = stdoutBuf.split(/\r?\n/);
      stdoutBuf = parts.pop() ?? '';
      for (const line of parts) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: { tools?: Array<{ name: string }> };
          };
          if (msg.id === 1) {
            child.stdin.write(
              JSON.stringify({
                jsonrpc: '2.0',
                method: 'notifications/initialized',
              }) + '\n',
            );
            child.stdin.write(
              JSON.stringify({
                jsonrpc: '2.0',
                id: 2,
                method: 'tools/list',
                params: {},
              }) + '\n',
            );
          } else if (msg.id === 2 && msg.result?.tools) {
            resolved = true;
            clearTimeout(timeout);
            child.stdin.end();
            child.kill();
            resolve(msg.result.tools.map((t) => t.name));
            return;
          }
        } catch {
          // Ignore partial JSON frames
        }
      }
    });

    child.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'content-lab-smoke', version: '0.1.0' },
        },
      }) + '\n',
    );
  });
}

async function main() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-smoke-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'smoke.db');
  resetDbForTesting();
  await ensureDbReady();

  try {
    console.log('1) Testing Channel Breakdown (@Fireship)...');
    const channelRes = await hybridYouTube.getChannelBreakdown('@Fireship', {
      limit: 20,
      forceRefresh: true,
    });
    assert.ok(
      channelRes.videos.length >= 10,
      `Expected >= 10 videos, got ${channelRes.videos.length}`,
    );
    assert.ok(
      channelRes.baselineLong.medianViews > 0,
      'Expected positive trimmed median views',
    );
    console.log(
      `   OK: ${channelRes.channel.title} (${channelRes.videos.length} videos, median=${channelRes.baselineLong.medianViews}, rssEnriched=${channelRes.rssEnrichedCount})`,
    );

    console.log('2) Testing Niche Outlier Search ("TypeScript")...');
    const searchRes = await hybridYouTube.searchNicheOutliers({
      query: 'TypeScript',
      limit: 10,
      minOutlierScore: 0,
    });
    assert.ok(
      searchRes.videos.length >= 5,
      `Expected >= 5 search videos, got ${searchRes.videos.length}`,
    );
    assert.ok(
      searchRes.telemetry.channelsHydrated >= 3,
      `Expected >= 3 hydrated channels, got ${searchRes.telemetry.channelsHydrated}`,
    );
    console.log(
      `   OK: ${searchRes.videos.length} results across ${searchRes.telemetry.channelsHydrated} channels in ${searchRes.telemetry.durationMs}ms`,
    );

    console.log('3) Testing Google Suggest Keyword Research ("youtube")...');
    const kwRes = await hybridYouTube.researchKeywords('youtube', {
      expandQuestions: true,
      analyzeCompetition: false,
    });
    assert.ok(
      kwRes.suggestions.length >= 5,
      `Expected >= 5 keyword suggestions, got ${kwRes.suggestions.length}`,
    );
    console.log(`   OK: ${kwRes.suggestions.length} autocomplete suggestions`);

    console.log('4) Testing Transcript Extraction...');
    const firstId = channelRes.videos[0]?.video.id;
    assert.ok(firstId, 'Expected first video ID');
    const detail = await hybridYouTube.getVideoDetail(firstId, {
      includeTranscript: true,
    });
    console.log(
      `   OK: video=${detail.enriched.video.id}, transcriptAvailable=${detail.transcript.available}, segments=${detail.transcript.segments.length}`,
    );

    console.log('5) Testing MCP Server stdio tools/list...');
    const mcpDist = path.resolve(
      process.cwd(),
      'packages',
      'mcp',
      'dist',
      'index.js',
    );
    const tools = await testMcpStdio(mcpDist);
    assert.equal(tools.length, 15, `Expected 15 MCP tools, got ${tools.length}`);
    console.log(`   OK: MCP exposed tools: ${tools.join(', ')}`);

    console.log('6) Testing Channel Demonetization Risk Audit (@Fireship)...');
    const demoAudit = await hybridYouTube.auditChannelDemonetization(
      '@Fireship',
      {
        includeThumbnails: true,
        includeTranscripts: true,
      },
    );
    assert.equal(
      demoAudit.signals.length,
      9,
      `Expected 9 demonetization signals, got ${demoAudit.signals.length}`,
    );
    assert.ok(
      demoAudit.sampledThumbnailsCount >= 5,
      `Expected >= 5 sampled thumbnails, got ${demoAudit.sampledThumbnailsCount}`,
    );
    assert.ok(
      demoAudit.overallRiskScore >= 0 && demoAudit.overallRiskScore <= 100,
      `Expected risk score 0..100, got ${demoAudit.overallRiskScore}`,
    );
    console.log(
      `   OK: risk=${demoAudit.overallRiskScore}% (${demoAudit.verdict}), thumbs=${demoAudit.sampledThumbnailsCount}, avgSim=${demoAudit.thumbnailSimilarityAvg}, transcripts=${demoAudit.sampledTranscriptsCount}`,
    );

    console.log('\nALL SMOKE CHECKS PASSED.');
  } finally {
    resetDbForTesting();
    delete process.env.CONTENT_LAB_DB_PATH;
    await new Promise((r) => setTimeout(r, 80));
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // ignore temp cleanup lock on Windows
    }
  }
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
