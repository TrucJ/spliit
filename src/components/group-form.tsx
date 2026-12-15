import { DeleteGroupButton } from '@/components/delete-group-button'
import { LeaveGroupButton } from '@/components/leave-group-button'
import { ParticipantRoleToggle } from '@/components/participant-role-toggle'
import { SubmitButton } from '@/components/submit-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Locale } from '@/i18n/request'
import { useAnalytics } from '@/lib/analytics/context'
import { getGroup } from '@/lib/api'
import { defaultCurrencyList, getCurrency } from '@/lib/currency'
import {
  GROUP_INFORMATION_MAX,
  groupFormSchema,
  GroupFormValues,
} from '@/lib/schemas'
import { zodResolver } from '@hookform/resolvers/zod'
import { Save, Trash2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { CurrencySelector } from './currency-selector'
import { Textarea } from './ui/textarea'

export type Props = {
  group?: NonNullable<Awaited<ReturnType<typeof getGroup>>>
  onSubmit: (
    groupFormValues: GroupFormValues,
    participantId?: string,
  ) => Promise<void>
  protectedParticipantIds?: string[]
  /** Resolved on the server, since the runtime variable is not public. */
  defaultCurrencyCode?: string
  /** Whether to offer deleting the group (ENABLE_GROUP_DELETION). */
  enableGroupDeletion?: boolean
  /** Defaults to true: a group being created has no existing Admin to gate against. */
  viewerIsAdmin?: boolean
  viewerParticipantId?: string
}

export function GroupForm({
  group,
  onSubmit,
  protectedParticipantIds = [],
  defaultCurrencyCode = 'USD',
  enableGroupDeletion = false,
  viewerIsAdmin = true,
  viewerParticipantId,
}: Props) {
  const locale = useLocale()
  const t = useTranslations('GroupForm')
  const form = useForm<GroupFormValues>({
    resolver: zodResolver(groupFormSchema),
    defaultValues: group
      ? {
          name: group.name,
          information: group.information ?? '',
          currency: group.currency ?? '',
          currencyCode: group.currencyCode ?? '',
          participants: group.participants.map(({ id, email, name }) => ({
            id,
            email,
            name: name ?? undefined,
          })),
        }
      : {
          name: '',
          information: '',
          currency: '',
          currencyCode: defaultCurrencyCode, // TODO: derive from the locale when not configured
          participants: [{ email: '' }, { email: '' }],
        },
  })
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'participants',
    keyName: 'key',
  })
  const sendEvent = useAnalytics()

  const [activeUser, setActiveUser] = useState<string | null>(null)
  useEffect(() => {
    if (activeUser === null) {
      const currentActiveUser =
        fields.find(
          (f) => f.id === localStorage.getItem(`${group?.id}-activeUser`),
        )?.email || t('Settings.ActiveUserField.none')
      setActiveUser(currentActiveUser)
    }
  }, [t, activeUser, fields, group?.id])

  const updateActiveUser = () => {
    if (!activeUser) return
    if (group?.id) {
      const participant = group.participants.find(
        (p) => p.email === activeUser,
      )
      if (participant?.id) {
        localStorage.setItem(`${group.id}-activeUser`, participant.id)
      } else {
        localStorage.setItem(`${group.id}-activeUser`, activeUser)
      }
    } else {
      localStorage.setItem('newGroup-activeUser', activeUser)
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(async (values) => {
          if (group) {
            sendEvent(
              { event: 'group: update', props: {} },
              `/groups/${group.id}/edit`,
            )
          } else {
            sendEvent({ event: 'group: create', props: {} }, `/groups`)
          }
          await onSubmit(
            values,
            group?.participants.find((p) => p.email === activeUser)?.id ??
              undefined,
          )
        })}
      >
        {viewerIsAdmin && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>{t('title')}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('NameField.label')}</FormLabel>
                  <FormControl>
                    <Input
                      className="text-base"
                      placeholder={t('NameField.placeholder')}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    {t('NameField.description')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="currencyCode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('CurrencyCodeField.label')}</FormLabel>
                  <CurrencySelector
                    currencies={defaultCurrencyList(
                      locale as Locale,
                      t('CurrencyCodeField.customOption'),
                    )}
                    defaultValue={form.watch(field.name) ?? ''}
                    onValueChange={(newCurrency) => {
                      field.onChange(newCurrency)
                      const currency = getCurrency(newCurrency)
                      if (
                        currency.code.length ||
                        form.getFieldState('currency').isTouched
                      )
                        form.setValue('currency', currency.symbol, {
                          shouldValidate: true,
                          shouldTouch: true,
                          shouldDirty: true,
                        })
                    }}
                    isLoading={false}
                  />
                  <FormDescription>
                    {t(
                      group
                        ? 'CurrencyCodeField.editDescription'
                        : 'CurrencyCodeField.createDescription',
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="currency"
              render={({ field }) => (
                <FormItem hidden={!!form.watch('currencyCode')?.length}>
                  <FormLabel>{t('CurrencyField.label')}</FormLabel>
                  <FormControl>
                    <Input
                      className="text-base"
                      placeholder={t('CurrencyField.placeholder')}
                      max={5}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    {t('CurrencyField.description')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="col-span-2">
              <FormField
                control={form.control}
                name="information"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('InformationField.label')}</FormLabel>
                    <FormControl>
                      <Textarea
                        rows={2}
                        className="text-base"
                        maxLength={GROUP_INFORMATION_MAX}
                        {...field}
                        placeholder={t('InformationField.placeholder')}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </CardContent>
        </Card>
        )}

        <Card className="mb-4">
          <CardHeader>
            <CardTitle>{t('Participants.title')}</CardTitle>
            <CardDescription>{t('Participants.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {fields.map((item, index) => {
                const isOwnRow =
                  !!item.id && item.id === viewerParticipantId
                const canRenameRow = viewerIsAdmin || isOwnRow
                const canRemoveRow = viewerIsAdmin && !isOwnRow
                const isAdminRow = group?.participants.find(
                  (p) => p.id === item.id,
                )?.isAdmin
                return (
                <li key={item.key} className="flex gap-2 items-center">
                  {canRenameRow ? (
                    <FormField
                      control={form.control}
                      name={`participants.${index}.email`}
                      render={({ field }) => (
                        <FormItem className="flex-1">
                          <FormLabel className="sr-only">
                            {t('Participants.emailLabel')} #{index + 1}
                          </FormLabel>
                          <FormControl>
                            <Input
                              className="text-base"
                              type="email"
                              {...field}
                              placeholder={t('Participants.emailPlaceholder')}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : (
                    <div className="flex-1 text-sm px-3">{item.email}</div>
                  )}
                  {canRenameRow ? (
                    <FormField
                      control={form.control}
                      name={`participants.${index}.name`}
                      render={({ field }) => (
                        <FormItem className="flex-1">
                          <FormLabel className="sr-only">
                            {t('Participants.nameLabel')} #{index + 1}
                          </FormLabel>
                          <FormControl>
                            <Input
                              className="text-base"
                              {...field}
                              placeholder={t('Participants.nameLabel')}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : (
                    <div className="flex-1 text-sm px-3">{item.name}</div>
                  )}
                  {isAdminRow && (
                    <Badge variant="secondary">
                      {t('Participants.adminBadge')}
                    </Badge>
                  )}
                  {viewerIsAdmin && group && item.id && (
                    <ParticipantRoleToggle
                      groupId={group.id}
                      participantId={item.id}
                      isAdmin={!!isAdminRow}
                    />
                  )}
                  {!canRemoveRow ? null : item.id &&
                    protectedParticipantIds.includes(item.id) ? (
                    <HoverCard>
                      <HoverCardTrigger>
                        <Button
                          variant="ghost"
                          className="text-destructive-"
                          type="button"
                          size="icon"
                          disabled
                        >
                          <Trash2 className="w-4 h-4 text-destructive opacity-50" />
                        </Button>
                      </HoverCardTrigger>
                      <HoverCardContent align="end" className="text-sm">
                        {t('Participants.protectedParticipant')}
                      </HoverCardContent>
                    </HoverCard>
                  ) : (
                    <Button
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => remove(index)}
                      type="button"
                      size="icon"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </li>
                )
              })}
            </ul>
          </CardContent>
          {(viewerIsAdmin || group) && (
          <CardFooter className="gap-2">
            {viewerIsAdmin && (
              <Button
                variant="secondary"
                onClick={() => {
                  append({ email: '' })
                }}
                type="button"
              >
                {t('Participants.add')}
              </Button>
            )}
            {group && <LeaveGroupButton groupId={group.id} />}
          </CardFooter>
          )}
        </Card>

        <Card className="mb-4">
          <CardHeader>
            <CardTitle>{t('Settings.title')}</CardTitle>
            <CardDescription>{t('Settings.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid sm:grid-cols-2 gap-4">
              {activeUser !== null && (
                <FormItem>
                  <FormLabel>{t('Settings.ActiveUserField.label')}</FormLabel>
                  <FormControl>
                    <Select
                      onValueChange={(value) => {
                        setActiveUser(value)
                      }}
                      defaultValue={activeUser}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={t(
                            'Settings.ActiveUserField.placeholder',
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          {
                            email: t('Settings.ActiveUserField.none'),
                            name: undefined,
                          },
                          ...form.watch('participants'),
                        ]
                          .filter((item) => item.email.length > 0)
                          .map(({ email, name }) => (
                            <SelectItem key={email} value={email}>
                              {name || email}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </FormControl>
                  <FormDescription>
                    {t('Settings.ActiveUserField.description')}
                  </FormDescription>
                </FormItem>
              )}
            </div>
          </CardContent>
        </Card>
        <div className="flex mt-4 gap-2">
          <SubmitButton
            loadingContent={t(group ? 'Settings.saving' : 'Settings.creating')}
            onClick={updateActiveUser}
          >
            <Save className="w-4 h-4 mr-2" />{' '}
            {t(group ? 'Settings.save' : 'Settings.create')}
          </SubmitButton>
          {!group && (
            <Button variant="ghost" asChild>
              <Link href="/groups">{t('Settings.cancel')}</Link>
            </Button>
          )}
        </div>

        {enableGroupDeletion && group && !group.deleteAt && viewerIsAdmin && (
          <Card className="mt-8 border-red-700">
            <CardHeader>
              <CardTitle className="text-red-700">
                {t('Delete.title')}
              </CardTitle>
              <CardDescription>{t('Delete.description')}</CardDescription>
            </CardHeader>
            <CardContent>
              <DeleteGroupButton group={group} />
            </CardContent>
          </Card>
        )}
      </form>
    </Form>
  )
}
