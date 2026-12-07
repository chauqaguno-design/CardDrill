<script setup lang="ts">
import { ref, watch } from 'vue'
import { parsePairingInput } from '../bridge'
import { useDrill } from '../composables/useCardDrill'
import Icon from './Icon.vue'

const d = useDrill()
const urlInput = ref('')
const tokenInput = ref('')
const statusMsg = ref('')
const statusOk = ref(true)
const busy = ref(false)

watch(() => d.mobileConnectOpen, (open) => {
  if (!open) return
  urlInput.value = d.remoteBaseUrl
  tokenInput.value = d.remoteToken
  statusMsg.value = ''
})

function onUrlInput(val: string) {
  urlInput.value = val
  const parsed = parsePairingInput(val)
  if (parsed.token) {
    tokenInput.value = parsed.token
    if (parsed.baseUrl) urlInput.value = parsed.baseUrl
  }
}

async function handleConnect() {
  if (busy.value) return
  busy.value = true
  statusMsg.value = ''
  try {
    const res = await d.connectToPc(urlInput.value, tokenInput.value)
    statusOk.value = res.ok
    statusMsg.value = res.message
    if (res.ok) {
      setTimeout(() => { d.mobileConnectOpen = false }, 700)
    }
  } finally {
    busy.value = false
  }
}

function handleDisconnect() {
  d.disconnectPc()
  urlInput.value = ''
  statusOk.value = true
  statusMsg.value = '已切换为纯离线模式（本机 288 题随时可刷）'
}
</script>

<template>
  <Teleport to="body">
    <div v-if="d.mobileConnectOpen" class="mobile-sheet-backdrop" @click.self="!busy && (d.mobileConnectOpen = false)">
      <section class="mobile-sheet connect-sheet" :data-theme="d.store.settings.theme" role="dialog" aria-modal="true" aria-label="连接电脑同步" data-testid="mobile-connect-sheet">
        <div class="mobile-sheet-head">
          <strong><Icon name="wifi" :size="16" /> 电脑端实时同步 & AI 引擎</strong>
          <button class="close-button" :disabled="busy" aria-label="关闭" @click="d.mobileConnectOpen = false"><Icon name="x" :size="18" /></button>
        </div>

        <div :class="['connect-status-card', d.remoteOnline ? 'is-online' : 'is-offline']">
          <div>
            <b>{{ d.remoteOnline ? '已连接电脑实时同步' : '当前为独立离线模式' }}</b>
            <p class="muted">
              {{ d.remoteOnline
                ? `${d.remoteBaseUrl || '当前局域网服务'} · Antigravity (agy) ${d.availability.agy ? '✓' : '未装'} · Codex ${d.availability.codex ? '✓' : '未装'}`
                : '本机已内置全部 288 题与遗忘算法；连上电脑后可双向同步进度并调用电脑本机 Antigravity (agy) / Codex CLI。' }}
            </p>
          </div>
          <button v-if="d.remoteOnline" class="subtle-button" :disabled="d.syncing" @click="d.syncNow(false)">
            <Icon name="refresh" :size="13" /> 立即同步
          </button>
        </div>

        <div class="connect-form">
          <label class="field-label">
            <span>电脑地址（支持局域网 IP 或外出 5G 远程穿透 HTTPS 链接）</span>
            <input
              :value="urlInput"
              data-testid="connect-url-input"
              placeholder="例如 https://xxx.trycloudflare.com/?token=984571 或 192.168.x.x"
              @input="onUrlInput(($event.target as HTMLInputElement).value)"
            />
          </label>
          <label class="field-label">
            <span>6 位配对码（电脑扫码页查看）</span>
            <input
              v-model="tokenInput"
              data-testid="connect-token-input"
              inputmode="numeric"
              maxlength="6"
              placeholder="例如 984571"
            />
          </label>
          <div class="connect-actions">
            <button class="primary" data-testid="connect-submit-btn" :disabled="busy" @click="handleConnect">
              <Icon name="wifi" :size="14" /> {{ busy ? '连接并同步中…' : '连接并双向同步' }}
            </button>
            <button v-if="d.remoteBaseUrl" :disabled="busy" @click="handleDisconnect">断开转纯离线</button>
          </div>
        </div>

        <p v-if="statusMsg" :class="statusOk ? 'notice' : 'error-message'" data-testid="connect-status-msg">{{ statusMsg }}</p>

        <small class="muted connect-hint">
          💡 <strong>外出 / 校园网免热点：</strong>在宿舍电脑的联动控制台点击「开启外出远程穿透」，粘贴生成的 <code>https://*.trycloudflare.com</code> 链接即可 5G 随时连回电脑调用 agy！平时纯刷题直接离线用即可（已内置 288 题）。
        </small>
      </section>
    </div>
  </Teleport>
</template>
