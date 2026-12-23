<script setup lang="ts">
const {
  user, form, baseline, avatarFile, removeAvatar, previewUrl, fieldErrors,
  submitError, submitMessage, loadError, accessStatus, reloadRequired, review,
  dirty, busy, isLoading, isSaving, canSave,
  edit, selectAvatar, resetAvatar, deleteAvatar, reload, discard, save,
} = useCmsProfile()
const auth = useAuth()
const fileInput = ref<HTMLInputElement>()
const avatarFailed = ref(false)
watch(previewUrl, () => { avatarFailed.value = false })
const disabled = computed(() => busy.value || [401, 403].includes(accessStatus.value ?? 0))
const initial = computed(() => form.firstName.trim().charAt(0).toUpperCase() || 'E')
const buttonClass = 'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-4 py-2 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60'
const inputClass = 'mt-2 min-h-11 w-full min-w-0 scroll-mt-24 rounded-lg border bg-bg-0 px-3 py-2 text-sm text-text-secondary focus:border-primary-500 focus:outline-2 focus:outline-offset-2 focus:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60'
const nameFields = [
  { key: 'firstName', label: 'Nama depan', autocomplete: 'given-name', max: 100 },
  { key: 'lastName', label: 'Nama belakang (opsional)', autocomplete: 'family-name', max: 100 },
] as const
const authorFields = [
  { key: 'slug', label: 'Slug penulis', max: 180, help: 'Bagian URL profil penulis. Gunakan huruf kecil, angka, dan tanda hubung. URL lama tetap diarahkan ke slug terbaru; slug lama tidak dapat dipakai ulang.' },
  { key: 'jobTitle', label: 'Jabatan', max: 120, help: 'Jabatan yang ditampilkan pada profil penulis.' },
  { key: 'bio', label: 'Bio', max: 2000, help: 'Teks biasa, maksimal 2.000 karakter.' },
  { key: 'linkedinUrl', label: 'LinkedIn (opsional)', max: 2048, help: 'Gunakan https://www.linkedin.com/in/nama/. Kosongkan untuk melepas tautan.' },
] as const

function chooseAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  selectAvatar(input.files?.[0])
  input.value = ''
}
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value || busy.value) { event.preventDefault(); event.returnValue = '' }
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnBeforeUnload))
onBeforeRouteLeave(() => !busy.value && (!dirty.value || confirm('Tinggalkan halaman dan buang perubahan profil yang belum disimpan?')))
</script>

<template>
  <section aria-labelledby="profile-title" class="min-w-0 max-w-5xl rounded-2xl border border-border-200 bg-bg-0 p-4 md:p-5 xl:p-6">
    <h2 id="profile-title" class="text-base font-semibold text-text-secondary">Profil saya</h2>
    <p class="mt-1 text-[13px] leading-6 text-text-tertiary">Kelola nama, foto, dan informasi penulis yang tampil pada artikel serta halaman panduan.</p>

    <p v-if="isLoading" role="status" class="mt-5 text-sm text-text-tertiary">Memuat profil…</p>
    <p v-if="loadError" role="alert" class="mt-5 text-sm text-error-700">{{ loadError }}</p>

    <form v-if="baseline" id="cms-profile-form" class="mt-6 space-y-6" novalidate :aria-busy="isSaving" @submit.prevent="save">
      <div class="min-w-0">
        <h3 class="text-sm font-semibold text-text-secondary">Foto profil</h3>
        <div class="mt-3 flex min-w-0 flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div class="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-200 bg-primary-50 text-3xl font-semibold text-primary-500">
            <img v-if="previewUrl && !avatarFailed" :src="previewUrl" alt="Pratinjau foto profil" width="96" height="96" class="size-full object-cover" @error="avatarFailed = true">
            <span v-else aria-label="Foto profil belum tersedia">{{ initial }}</span>
          </div>
          <div class="min-w-0 space-y-2">
            <div class="flex flex-wrap gap-2">
              <input id="profile-avatar" ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" hidden :disabled="disabled" aria-label="Pilih foto profil" @change="chooseAvatar">
              <button id="profile-choose-avatar" type="button" :disabled="disabled" :class="buttonClass" class="border border-border-200 text-text-secondary" aria-describedby="profile-avatar-help" @click="fileInput?.click()">Pilih foto</button>
              <button v-if="previewUrl" id="profile-remove-avatar" type="button" :disabled="disabled" :class="buttonClass" class="border border-border-200 text-error-700" @click="deleteAvatar">Hapus foto</button>
              <button v-if="avatarFile || removeAvatar" type="button" :disabled="disabled" :class="buttonClass" class="text-text-secondary underline underline-offset-4" @click="resetAvatar">Batalkan perubahan foto</button>
            </div>
            <p id="profile-avatar-help" class="text-xs leading-5 text-text-tertiary">JPEG, PNG, atau WebP, maksimal 5 MiB. Foto baru disimpan saat Anda memilih Simpan profil.</p>
            <p v-if="avatarFile" role="status" class="wrap-anywhere text-xs leading-5 text-text-secondary">Foto dipilih: {{ avatarFile.name }}</p>
            <p v-if="removeAvatar" role="status" class="text-xs leading-5 text-text-secondary">Foto akan dihapus setelah profil disimpan.</p>
            <p v-if="avatarFailed" role="status" class="text-xs leading-5 text-text-tertiary">Pratinjau foto tidak dapat ditampilkan. Anda dapat memilih foto lain.</p>
            <p v-if="fieldErrors.avatar" id="profile-avatar-error" role="alert" class="text-xs leading-5 text-error-700">{{ fieldErrors.avatar }}</p>
          </div>
        </div>
      </div>

      <div class="grid min-w-0 gap-5 lg:grid-cols-2">
        <div v-for="field in nameFields" :key="field.key" class="min-w-0">
          <label :for="`profile-${field.key}`" class="text-sm font-medium text-text-secondary">{{ field.label }}</label>
          <input :id="`profile-${field.key}`" :value="form[field.key]" type="text" :autocomplete="field.autocomplete" :maxlength="field.max" :disabled="disabled" :class="[inputClass, fieldErrors[field.key] ? 'border-error-600' : 'border-border-200']" :aria-invalid="!!fieldErrors[field.key]" :aria-describedby="fieldErrors[field.key] ? `profile-${field.key}-error` : undefined" @input="edit(field.key, ($event.target as HTMLInputElement).value)">
          <p v-if="fieldErrors[field.key]" :id="`profile-${field.key}-error`" role="alert" class="mt-1 text-xs leading-5 text-error-700">{{ fieldErrors[field.key] }}</p>
        </div>
      </div>

      <dl class="grid min-w-0 gap-4 rounded-xl border border-border-200 p-4 text-sm lg:grid-cols-2 [&>div]:min-w-0 [&_dd]:mt-1 [&_dd]:wrap-anywhere [&_dt]:text-xs [&_dt]:text-text-tertiary">
        <div><dt>Email akun</dt><dd>{{ baseline.email }}</dd></div>
      </dl>

      <fieldset v-if="baseline.authorProfile" class="min-w-0 space-y-5 border-t border-border-200 pt-5" :disabled="disabled">
        <legend class="px-1 text-sm font-semibold text-text-secondary">Informasi penulis</legend>
        <div v-for="field in authorFields" :key="field.key" class="min-w-0">
          <label :for="`profile-${field.key}`" class="text-sm font-medium text-text-secondary">{{ field.label }}</label>
          <textarea v-if="field.key === 'bio'" :id="`profile-${field.key}`" :value="form.bio" rows="5" :maxlength="field.max" :class="[inputClass, 'resize-y', fieldErrors.bio ? 'border-error-600' : 'border-border-200']" :aria-invalid="!!fieldErrors.bio" :aria-describedby="`profile-bio-help${fieldErrors.bio ? ' profile-bio-error' : ''}`" @input="edit('bio', ($event.target as HTMLTextAreaElement).value)" />
          <input v-else :id="`profile-${field.key}`" :value="form[field.key]" :type="field.key === 'linkedinUrl' ? 'url' : 'text'" :autocomplete="field.key === 'jobTitle' ? 'organization-title' : 'url'" :maxlength="field.max" :class="[inputClass, fieldErrors[field.key] ? 'border-error-600' : 'border-border-200']" :aria-invalid="!!fieldErrors[field.key]" :aria-describedby="`profile-${field.key}-help${fieldErrors[field.key] ? ` profile-${field.key}-error` : ''}`" @input="edit(field.key, ($event.target as HTMLInputElement).value)">
          <p :id="`profile-${field.key}-help`" class="mt-2 text-xs leading-5 text-text-tertiary">{{ field.help }}</p>
          <p v-if="field.key === 'slug'" class="mt-1 wrap-anywhere text-xs leading-5 text-text-tertiary">URL profil: /artikel/author/{{ form.slug.trim() }}</p>
          <p v-if="fieldErrors[field.key]" :id="`profile-${field.key}-error`" role="alert" class="mt-1 text-xs leading-5 text-error-700">{{ fieldErrors[field.key] }}</p>
        </div>
      </fieldset>
      <p v-else class="rounded-xl border border-border-200 p-4 text-[13px] leading-6 text-text-tertiary">Profil penulis belum tersedia untuk akun ini. Nama dan foto tetap dapat diperbarui. Hubungi pengelola CMS untuk menyiapkan profil penulis.</p>

      <div v-if="review && user" class="space-y-2 rounded-xl border border-border-200 p-4 text-sm" aria-labelledby="profile-review-title">
        <h3 id="profile-review-title" class="font-semibold">Profil yang tersimpan saat ini</h3>
        <p class="wrap-anywhere">{{ user.firstName }} {{ user.lastName }}</p>
        <p v-if="user.authorProfile" class="whitespace-pre-wrap wrap-anywhere text-text-tertiary">{{ user.authorProfile.jobTitle }} · {{ user.authorProfile.bio }}</p>
        <p v-if="user.authorProfile?.linkedinUrl" class="wrap-anywhere text-text-tertiary">{{ user.authorProfile.linkedinUrl }}</p>
        <img v-if="user.avatarUrl" :src="user.avatarUrl" alt="Foto profil yang tersimpan di server" width="64" height="64" class="size-16 rounded-full object-cover">
        <p v-else class="text-text-tertiary">Tanpa foto profil.</p>
      </div>

      <p v-if="submitError" role="alert" class="wrap-anywhere text-sm leading-6 text-error-700">{{ submitError }}</p>
      <p v-if="submitMessage" role="status" class="wrap-anywhere text-sm leading-6 text-text-secondary">{{ submitMessage }}</p>
      <div class="flex flex-wrap gap-3">
        <button id="profile-save" type="submit" :disabled="!canSave" :class="buttonClass" class="bg-primary-500 text-white hover:bg-primary-600">{{ isSaving ? 'Menyimpan…' : 'Simpan profil' }}</button>
        <button type="button" :disabled="busy" :class="buttonClass" class="border border-border-200 text-text-secondary" @click="reload">{{ reloadRequired ? 'Periksa profil tersimpan' : 'Muat ulang profil' }}</button>
        <button v-if="dirty" type="button" :disabled="busy" :class="buttonClass" class="text-text-secondary underline underline-offset-4" @click="discard">Batalkan perubahan</button>
      </div>
    </form>

    <button v-else-if="loadError" type="button" :disabled="busy" :class="buttonClass" class="mt-4 border border-border-200 text-text-secondary" @click="reload">Muat ulang profil</button>
    <button v-if="[401, 403].includes(accessStatus ?? 0)" type="button" :disabled="auth.isLoggingOut.value" :class="buttonClass" class="mt-4 border border-border-200 text-text-secondary" @click="auth.logout">Masuk kembali</button>
  </section>
</template>
