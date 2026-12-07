<script setup lang="ts">
definePageMeta({
  layout: 'marketing',
})

const title = 'Kebijakan & Ketentuan'
const description = 'Acuan resmi syarat layanan, tata cara transaksi, dan ketentuan operasional yang berlaku pada setiap layanan ETH Cargo.'

useSeoMeta({
  title: `${title} | ETH Cargo`,
  description,
  ogTitle: `${title} | ETH Cargo`,
  ogDescription: description,
  ogType: 'website',
})
</script>

<template>
  <MarketingSectionsPolicyDirectory :title="title" :description="description" />
</template>