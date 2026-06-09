-- Add out_for_delivery status to order_status enum
-- This is the "En Route" step between picked_up and delivered
-- Driver app sets this when tapping "En Route" button
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'out_for_delivery' AFTER 'picked_up';
