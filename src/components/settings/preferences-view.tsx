import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { NotificationSetting } from "@/types";

interface PreferencesViewProps {
  defaultDisplayName: string;
  notifications: NotificationSetting[];
}

export function PreferencesView({
  defaultDisplayName,
  notifications,
}: PreferencesViewProps) {
  return (
    <div className="max-w-[900px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Preferences"
        description="Customize your workspace defaults, study targets, and notifications."
        actions={
          <Button type="button" variant="default">
            Save Preferences
          </Button>
        }
      />

      {/* General */}
      <Card className="p-6">
        <CardTitle>General</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Display name</span>
            <Input
              type="text"
              defaultValue={defaultDisplayName}
              className="bg-surface py-2 text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Time zone</span>
            <Select defaultValue="pst" className="w-full">
              <option value="pst">America/Los_Angeles (PST)</option>
              <option value="est">America/New_York (EST)</option>
              <option value="utc">UTC</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Date format</span>
            <Select defaultValue="mmm" className="w-full">
              <option value="mmm">MMM DD, YYYY (Dec 30, 2026)</option>
              <option value="iso">YYYY-MM-DD</option>
              <option value="dmy">DD/MM/YYYY</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Week starting day
            </span>
            <Select defaultValue="mon" className="w-full">
              <option value="mon">Monday</option>
              <option value="sun">Sunday</option>
            </Select>
          </label>
        </div>
      </Card>

      {/* Study Preferences */}
      <Card className="p-6">
        <CardTitle>Study Preferences</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Daily study target
            </span>
            <Select defaultValue="3" className="w-full">
              <option value="3">3 hours</option>
              <option value="2">2 hours</option>
              <option value="4">4 hours</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred session length
            </span>
            <Select defaultValue="45" className="w-full">
              <option value="45">45 minutes</option>
              <option value="60">60 minutes</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Break duration
            </span>
            <Select defaultValue="15" className="w-full">
              <option value="15">15 minutes</option>
              <option value="10">10 minutes</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Default course priority
            </span>
            <Select defaultValue="medium" className="w-full">
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="low">Low</option>
            </Select>
          </label>
        </div>
      </Card>

      {/* Notifications */}
      <Card className="p-6">
        <CardTitle>Notifications</CardTitle>
        <div className="divide-y divide-border">
          {notifications.map((setting) => (
            <label
              key={setting.id}
              className="py-3 flex items-center justify-between gap-4 cursor-pointer first:pt-1 last:pb-0"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-label-md text-on-surface">
                  {setting.title}
                </span>
                <span className="text-body-sm text-text-secondary">
                  {setting.description}
                </span>
              </div>
              <Checkbox defaultChecked={setting.defaultEnabled} />
            </label>
          ))}
        </div>
      </Card>

      {/* Appearance */}
      <Card className="p-6">
        <CardTitle>Appearance</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Theme preference
            </span>
            <Select defaultValue="light" className="w-full">
              <option value="light">Monochrome Light (Default)</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Interface density
            </span>
            <Select defaultValue="comfortable" className="w-full">
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </Select>
          </label>
        </div>
      </Card>
    </div>
  );
}
