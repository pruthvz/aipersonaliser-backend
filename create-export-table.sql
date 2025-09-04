-- Create export_history table for tracking exports
CREATE TABLE IF NOT EXISTS public.export_history (
  id uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  user_id uuid NOT NULL,
  format text NOT NULL, -- 'csv', 'json', 'instantly', 'smartlead'
  count integer NOT NULL, -- number of personalizations exported
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT export_history_pkey PRIMARY KEY (id),
  CONSTRAINT export_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_export_history_user_id ON public.export_history USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_export_history_created_at ON public.export_history USING btree (created_at);

-- Enable RLS
ALTER TABLE public.export_history ENABLE ROW LEVEL SECURITY;

-- Create RLS policy
CREATE POLICY "Users can view their own export history" ON public.export_history
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own export history" ON public.export_history
  FOR INSERT WITH CHECK (auth.uid() = user_id);
