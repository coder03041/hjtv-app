<template>
  <expertsManager :request="http" getUrl="/api/experts/get" saveUrl="/api/experts/save" aiFillUrl="/api/experts/aiFill" :embedded="true" @saved="notifyUpdated" />
</template>

<script setup lang="ts">
import expertsManager from "@toonflow/multi-tenant-admin-web/experts";
import http from "@/lib/http";

function notifyUpdated() {
  window.dispatchEvent(new CustomEvent("toonflow:experts-updated"));
}
</script>
