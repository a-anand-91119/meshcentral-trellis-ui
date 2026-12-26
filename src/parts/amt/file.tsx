import { useRef } from 'react';
import { Upload, X } from 'lucide-react';
import { Button, IconButton } from '../../ui/kit.tsx';

export function ImageFile({
  label,
  accept,
  value,
  choose,
}: {
  label: string;
  accept: string;
  value?: File | string;
  choose: (file?: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="field amt-file">
      <span>{label}</span>
      <div className="amt-row">
        <Button icon={Upload} onClick={() => input.current?.click()} aria-label={'Choose ' + label}>
          <span className="clip">{value instanceof File ? value.name : 'Choose a file'}</span>
        </Button>
        {value && <IconButton label={'Clear ' + label} icon={X} onClick={() => choose()} />}
        <input
          hidden
          ref={input}
          type="file"
          accept={accept}
          onChange={e => {
            choose(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}
