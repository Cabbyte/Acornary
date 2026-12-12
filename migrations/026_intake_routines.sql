-- Preferences belong to the operator in a single household, never to the shared SKU.
CREATE TABLE intake_preferences (
 household_id text NOT NULL,
 actor_id text NOT NULL,
 alias text NOT NULL,
 version uuid NOT NULL,
 catalog_node_id text NOT NULL,
 location_id text,
 weight_unit text CHECK (weight_unit IN ('g','kg')),
 dependencies jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (household_id, actor_id, alias),
 UNIQUE (household_id, actor_id, version),
 FOREIGN KEY (household_id,actor_id) REFERENCES actors(household_id,id),
 FOREIGN KEY (household_id,catalog_node_id) REFERENCES catalog_nodes(household_id,id),
 FOREIGN KEY (household_id,location_id) REFERENCES items(household_id,id)
);
-- Only used as a routing hint. An OAuth grant never changes its household.
CREATE TABLE intake_home (
 user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
 membership_id text NOT NULL REFERENCES household_members(id) ON DELETE CASCADE
);
CREATE INDEX intake_recent_receipts ON operations(household_id,actor_id,created_at DESC)
 WHERE result ? 'receipt' OR result ? 'print_item_ids';
